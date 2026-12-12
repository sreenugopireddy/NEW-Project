import io
from datetime import datetime
import pandas as pd
from flask import Blueprint, request, jsonify
from app.extensions import db
from app.models import Consumer, MeterReading
from app.utils.auth_utils import role_required, get_current_user
from app.utils.audit import log_activity
from app.services.billing_service import calculate_bill_amount, generate_bill_for_reading

readings_bp = Blueprint("readings", __name__)


@readings_bp.route("", methods=["GET"])
@role_required("admin", "officer", "consumer")
def list_readings():
    current_user = get_current_user()
    month = (request.args.get("month") or "").strip()  # YYYY-MM
    consumer_db_id = request.args.get("consumer_db_id")

    query = MeterReading.query
    if current_user.role == "consumer":
        if not current_user.consumer_profile:
            return jsonify({"readings": []}), 200
        query = query.filter(MeterReading.consumer_db_id == current_user.consumer_profile.id)
    elif consumer_db_id:
        query = query.filter(MeterReading.consumer_db_id == int(consumer_db_id))

    if month:
        query = query.filter(db.func.strftime("%Y-%m", MeterReading.reading_date) == month)

    readings = query.order_by(MeterReading.reading_date.desc(), MeterReading.id.desc()).limit(300).all()
    return jsonify({"readings": [r.to_dict() for r in readings]}), 200


@readings_bp.route("", methods=["POST"])
@role_required("admin")
def create_reading():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}

    consumer_db_id = data.get("consumer_db_id")
    consumer_id_str = (data.get("consumer_id") or "").strip()
    consumer = None
    if consumer_db_id:
        consumer = Consumer.query.get(int(consumer_db_id))
    elif consumer_id_str:
        consumer = Consumer.query.filter_by(consumer_id=consumer_id_str).first()

    if not consumer:
        return jsonify({"error": "Valid consumer is required."}), 404

    try:
        prev_reading = float(data.get("previous_reading"))
        curr_reading = float(data.get("current_reading"))
    except (TypeError, ValueError):
        return jsonify({"error": "Numeric previous_reading and current_reading are required."}), 400

    if prev_reading < 0 or curr_reading < 0:
        return jsonify({"error": "Meter readings cannot be negative."}), 400
    if curr_reading < prev_reading:
        return jsonify({"error": "Invalid reading: Current reading cannot be less than previous reading."}), 400

    reading_date_str = (data.get("reading_date") or "").strip()
    try:
        reading_date = datetime.strptime(reading_date_str, "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"error": "Valid reading_date (YYYY-MM-DD) is required."}), 400

    # Duplicate detection
    dup = MeterReading.query.filter_by(consumer_db_id=consumer.id, reading_date=reading_date).first()
    if dup:
        return jsonify({"error": f"Duplicate reading: a reading already exists for {consumer.consumer_id} on {reading_date_str}."}), 409

    units_consumed = round(curr_reading - prev_reading, 2)
    last_reading = (
        MeterReading.query.filter(
            MeterReading.consumer_db_id == consumer.id,
            MeterReading.reading_date < reading_date,
        )
        .order_by(MeterReading.reading_date.desc())
        .first()
    )
    prev_month_units = float(data.get("previous_month_units") or (last_reading.units_consumed if last_reading else units_consumed))
    meter_event_flag = int(data.get("meter_event_flag") or 0)
    bill_calc = calculate_bill_amount(units_consumed, consumer.connection_type)

    reading = MeterReading(
        consumer_db_id=consumer.id,
        meter_number=consumer.meter_number,
        previous_reading=prev_reading,
        current_reading=curr_reading,
        units_consumed=units_consumed,
        previous_month_units=prev_month_units,
        reading_date=reading_date,
        billing_amount=bill_calc["total_amount"],
        meter_event_flag=meter_event_flag,
        source="manual",
    )
    db.session.add(reading)
    db.session.flush()

    if data.get("generate_bill", True):
        generate_bill_for_reading(consumer, reading)

    log_activity(current_user, "Added Meter Reading", f"{consumer.consumer_id} on {reading_date_str}: {units_consumed} kWh")
    db.session.commit()
    return jsonify({"reading": reading.to_dict(), "message": "Meter reading recorded successfully."}), 201


@readings_bp.route("/<int:reading_id>", methods=["PUT"])
@role_required("admin")
def update_reading(reading_id):
    current_user = get_current_user()
    reading = MeterReading.query.get_or_404(reading_id)
    data = request.get_json(silent=True) or {}

    prev_reading = float(data.get("previous_reading", reading.previous_reading))
    curr_reading = float(data.get("current_reading", reading.current_reading))
    if prev_reading < 0 or curr_reading < 0 or curr_reading < prev_reading:
        return jsonify({"error": "Invalid readings: current reading must be >= previous reading and non-negative."}), 400

    reading.previous_reading = prev_reading
    reading.current_reading = curr_reading
    reading.units_consumed = round(curr_reading - prev_reading, 2)
    if "meter_event_flag" in data:
        reading.meter_event_flag = int(data["meter_event_flag"])

    bill_calc = calculate_bill_amount(reading.units_consumed, reading.consumer.connection_type)
    reading.billing_amount = bill_calc["total_amount"]

    log_activity(current_user, "Updated Meter Reading", f"Updated reading #{reading.id} ({reading.units_consumed} kWh)")
    db.session.commit()
    return jsonify({"reading": reading.to_dict(), "message": "Reading updated successfully."}), 200


@readings_bp.route("/import-csv", methods=["POST"])
@role_required("admin")
def import_readings_csv():
    current_user = get_current_user()
    if "file" not in request.files:
        return jsonify({"error": "CSV file is required."}), 400

    file = request.files["file"]
    try:
        df = pd.read_csv(io.BytesIO(file.read()))
    except Exception as exc:
        return jsonify({"error": f"Could not parse CSV file: {str(exc)}"}), 400

    required_cols = {"consumer_id", "previous_reading", "current_reading", "reading_date"}
    if not required_cols.issubset(set(df.columns)):
        return jsonify({"error": f"Missing required columns: {sorted(list(required_cols - set(df.columns)))}"}), 400

    inserted = 0
    duplicates = 0
    errors = []

    for idx, row in df.iterrows():
        cid = str(row["consumer_id"]).strip()
        consumer = Consumer.query.filter_by(consumer_id=cid).first()
        if not consumer:
            errors.append(f"Row {idx + 1}: Consumer {cid} not found")
            continue
        try:
            prev_r = float(row["previous_reading"])
            curr_r = float(row["current_reading"])
            r_date = datetime.strptime(str(row["reading_date"]).strip(), "%Y-%m-%d").date()
            if prev_r < 0 or curr_r < prev_r:
                errors.append(f"Row {idx + 1}: Invalid reading values")
                continue
        except Exception:
            errors.append(f"Row {idx + 1}: Invalid numeric or date format")
            continue

        if MeterReading.query.filter_by(consumer_db_id=consumer.id, reading_date=r_date).first():
            duplicates += 1
            continue

        units = round(curr_r - prev_r, 2)
        calc = calculate_bill_amount(units, consumer.connection_type)
        reading = MeterReading(
            consumer_db_id=consumer.id,
            meter_number=consumer.meter_number,
            previous_reading=prev_r,
            current_reading=curr_r,
            units_consumed=units,
            previous_month_units=float(row.get("previous_month_units", units)),
            reading_date=r_date,
            billing_amount=calc["total_amount"],
            meter_event_flag=int(row.get("meter_event_flag", 0)),
            source="csv",
        )
        db.session.add(reading)
        inserted += 1

    log_activity(current_user, "Imported Meter Readings CSV", f"Inserted {inserted}, skipped {duplicates} duplicates")
    db.session.commit()
    return jsonify({
        "message": "CSV import completed.",
        "inserted": inserted,
        "duplicates_skipped": duplicates,
        "errors": errors[:20],
    }), 200
