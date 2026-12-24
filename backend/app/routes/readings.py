import io
import math
from datetime import date, datetime, timedelta
import pandas as pd
from flask import Blueprint, request, jsonify
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models import Bill, Consumer, DetectionResult, MeterReading
from app.utils.auth_utils import role_required, get_current_user, get_assigned_consumer_ids
from app.utils.audit import log_activity
from app.services.billing_service import calculate_bill_amount, generate_bill_for_reading

readings_bp = Blueprint("readings", __name__)


def _parse_reading_date(value):
    if not isinstance(value, str):
        return None
    try:
        reading_date = date.fromisoformat(value)
    except ValueError:
        return None
    if reading_date.isoformat() != value or reading_date > date.today():
        return None
    return reading_date


def _parse_counter(value):
    if isinstance(value, bool):
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(parsed) or parsed < 0:
        return None
    return parsed


def _parse_event_flag(value):
    if isinstance(value, bool):
        return None
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    if str(value).strip() not in ("0", "1") or parsed not in (0, 1):
        return None
    return parsed


def _resolve_consumer(data):
    consumer_db_id = data.get("consumer_db_id")
    consumer_id = data.get("consumer_id")
    consumer = None

    if consumer_db_id is not None and consumer_db_id != "":
        if isinstance(consumer_db_id, bool):
            return None, "consumer_db_id must be a valid integer.", 400
        try:
            parsed_id = int(consumer_db_id)
        except (TypeError, ValueError):
            return None, "consumer_db_id must be a valid integer.", 400
        if str(consumer_db_id).strip() not in (str(parsed_id), f"+{parsed_id}"):
            return None, "consumer_db_id must be a valid integer.", 400
        consumer = db.session.get(Consumer, parsed_id)
        if consumer is None:
            return None, "Consumer not found.", 404

    if consumer_id is not None:
        if not isinstance(consumer_id, str) or not consumer_id.strip():
            return None, "consumer_id must be a non-empty ID.", 400
        by_public_id = Consumer.query.filter_by(consumer_id=consumer_id.strip()).first()
        if consumer is not None and (
            by_public_id is None or by_public_id.id != consumer.id
        ):
            return None, "consumer_id and consumer_db_id do not match.", 400
        if consumer is None:
            consumer = by_public_id

    if consumer is None:
        return None, "Valid consumer is required.", 404

    meter_number = data.get("meter_number")
    meter_id = data.get("meter_id")
    if meter_number is not None and meter_id is not None and meter_number != meter_id:
        return None, "meter_number and meter_id do not match.", 400
    meter_number = meter_number if meter_number is not None else meter_id
    if meter_number is not None:
        if not isinstance(meter_number, str) or meter_number.strip() != consumer.meter_number:
            return None, "Meter ID does not match the selected consumer.", 400
    return consumer, None, None


def _has_duplicate_reading(consumer, reading_date, exclude_id=None):
    query = MeterReading.query.filter(
        MeterReading.reading_date == reading_date,
        or_(
            MeterReading.consumer_db_id == consumer.id,
            MeterReading.meter_number == consumer.meter_number,
        ),
    )
    if exclude_id is not None:
        query = query.filter(MeterReading.id != exclude_id)
    return query.first() is not None


def _refresh_previous_month_units(consumer_db_id):
    previous_units = None
    readings = MeterReading.query.filter_by(
        consumer_db_id=consumer_db_id
    ).order_by(MeterReading.reading_date.asc(), MeterReading.id.asc()).all()
    for reading in readings:
        reading.previous_month_units = (
            previous_units if previous_units is not None else reading.units_consumed
        )
        previous_units = reading.units_consumed


def _update_linked_demo_bills(reading, bills):
    calculation = calculate_bill_amount(
        reading.units_consumed, reading.consumer.connection_type
    )
    reading.billing_amount = calculation["total_amount"]
    billing_month = reading.reading_date.strftime("%Y-%m")
    bill_number = f"BILL-{reading.consumer.consumer_id}-{billing_month}-{reading.id}"
    for bill in bills:
        bill.bill_number = bill_number
        bill.consumer_db_id = reading.consumer_db_id
        bill.billing_month = billing_month
        bill.units_consumed = reading.units_consumed
        bill.rate_per_unit = calculation["rate_per_unit"]
        bill.fixed_charge = calculation["fixed_charge"]
        bill.tax_amount = calculation["tax_amount"]
        bill.total_amount = calculation["total_amount"]
        bill.due_date = reading.reading_date + timedelta(days=15)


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
    elif current_user.role == "officer":
        query = query.filter(MeterReading.consumer_db_id.in_(get_assigned_consumer_ids(current_user)))

    if consumer_db_id:
        try:
            consumer_db_id = int(consumer_db_id)
        except ValueError:
            return jsonify({"error": "consumer_db_id must be an integer."}), 400
        query = query.filter(MeterReading.consumer_db_id == consumer_db_id)

    if month:
        query = query.filter(db.func.strftime("%Y-%m", MeterReading.reading_date) == month)

    readings = query.order_by(MeterReading.reading_date.desc(), MeterReading.id.desc()).limit(300).all()
    return jsonify({"readings": [r.to_dict() for r in readings]}), 200


@readings_bp.route("/<int:reading_id>", methods=["GET"])
@role_required("admin", "officer", "consumer")
def get_reading(reading_id):
    current_user = get_current_user()
    reading = db.session.get(MeterReading, reading_id)
    if not reading:
        return jsonify({"error": "Meter reading not found."}), 404
    if current_user.role == "consumer" and (
        not current_user.consumer_profile
        or reading.consumer_db_id != current_user.consumer_profile.id
    ):
        return jsonify({"error": "Forbidden: cannot access another consumer's reading."}), 403
    if current_user.role == "officer" and not MeterReading.query.filter(
        MeterReading.id == reading.id,
        MeterReading.consumer_db_id.in_(get_assigned_consumer_ids(current_user)),
    ).first():
        return jsonify({"error": "Forbidden: reading is outside your assigned cases."}), 403
    return jsonify({"reading": reading.to_dict()}), 200


@readings_bp.route("", methods=["POST"])
@role_required("admin")
def create_reading():
    current_user = get_current_user()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON reading object is required."}), 400

    consumer, consumer_error, status_code = _resolve_consumer(data)
    if consumer_error:
        return jsonify({"error": consumer_error}), status_code

    prev_reading = _parse_counter(data.get("previous_reading"))
    curr_reading = _parse_counter(data.get("current_reading"))
    if prev_reading is None or curr_reading is None:
        return jsonify({"error": "Non-negative numeric previous_reading and current_reading are required."}), 400
    if curr_reading < prev_reading:
        return jsonify({"error": "Invalid reading: Current reading cannot be less than previous reading."}), 400

    reading_date_str = data.get("reading_date")
    reading_date = _parse_reading_date(reading_date_str)
    if reading_date is None:
        return jsonify({"error": "Valid non-future reading_date (YYYY-MM-DD) is required."}), 400

    if _has_duplicate_reading(consumer, reading_date):
        return jsonify({"error": f"Duplicate reading: a reading already exists for {consumer.consumer_id} on {reading_date_str}."}), 409

    units_consumed = round(curr_reading - prev_reading, 2)
    if "units_consumed" in data:
        supplied_units = _parse_counter(data["units_consumed"])
        if supplied_units is None or round(supplied_units, 2) != units_consumed:
            return jsonify({"error": "units_consumed must equal current_reading minus previous_reading."}), 400
    meter_event_flag = _parse_event_flag(data.get("meter_event_flag", 0))
    if meter_event_flag is None:
        return jsonify({"error": "meter_event_flag must be 0 or 1."}), 400
    generate_bill = data.get("generate_bill", True)
    if not isinstance(generate_bill, bool):
        return jsonify({"error": "generate_bill must be a boolean."}), 400
    bill_calc = calculate_bill_amount(units_consumed, consumer.connection_type)

    reading = MeterReading(
        consumer_db_id=consumer.id,
        meter_number=consumer.meter_number,
        previous_reading=prev_reading,
        current_reading=curr_reading,
        units_consumed=units_consumed,
        previous_month_units=units_consumed,
        reading_date=reading_date,
        billing_amount=bill_calc["total_amount"],
        meter_event_flag=meter_event_flag,
        source="manual",
    )
    db.session.add(reading)
    try:
        db.session.flush()
        _refresh_previous_month_units(consumer.id)
        if generate_bill:
            generate_bill_for_reading(consumer, reading)
        log_activity(current_user, "Added Meter Reading", f"{consumer.consumer_id} on {reading_date_str}: {units_consumed} kWh")
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "A reading already exists for this meter and date."}), 409
    return jsonify({"reading": reading.to_dict(), "message": "Meter reading recorded successfully."}), 201


@readings_bp.route("/<int:reading_id>", methods=["PUT"])
@role_required("admin")
def update_reading(reading_id):
    current_user = get_current_user()
    reading = db.session.get(MeterReading, reading_id)
    if not reading:
        return jsonify({"error": "Meter reading not found."}), 404
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not data:
        return jsonify({"error": "A non-empty JSON reading object is required."}), 400

    consumer = reading.consumer
    if "consumer_db_id" in data:
        consumer_db_id = data["consumer_db_id"]
        if isinstance(consumer_db_id, bool):
            return jsonify({"error": "consumer_db_id must be a valid integer."}), 400
        try:
            parsed_consumer_id = int(consumer_db_id)
        except (TypeError, ValueError):
            return jsonify({"error": "consumer_db_id must be a valid integer."}), 400
        if parsed_consumer_id != reading.consumer_db_id:
            return jsonify({"error": "A reading cannot be reassigned to another consumer."}), 400
    if "consumer_id" in data and (
        not isinstance(data["consumer_id"], str)
        or data["consumer_id"].strip() != consumer.consumer_id
    ):
        return jsonify({"error": "consumer_id does not match this reading."}), 400
    meter_number = data.get("meter_number")
    meter_id = data.get("meter_id")
    if meter_number is not None and meter_id is not None and meter_number != meter_id:
        return jsonify({"error": "meter_number and meter_id do not match."}), 400
    meter_number = meter_number if meter_number is not None else meter_id
    if meter_number is not None and (
        not isinstance(meter_number, str) or meter_number.strip() != reading.meter_number
    ):
        return jsonify({"error": "Meter ID does not match this reading's consumer."}), 400

    reading_date = _parse_reading_date(
        data.get("reading_date", reading.reading_date.isoformat())
    )
    if reading_date is None:
        return jsonify({"error": "Valid non-future reading_date (YYYY-MM-DD) is required."}), 400
    if _has_duplicate_reading(consumer, reading_date, exclude_id=reading.id):
        return jsonify({"error": "A reading already exists for this meter and date."}), 409

    prev_reading = _parse_counter(data.get("previous_reading", reading.previous_reading))
    curr_reading = _parse_counter(data.get("current_reading", reading.current_reading))
    if prev_reading is None or curr_reading is None:
        return jsonify({"error": "Non-negative numeric previous_reading and current_reading are required."}), 400
    if curr_reading < prev_reading:
        return jsonify({"error": "Current reading cannot be less than previous reading."}), 400
    units_consumed = round(curr_reading - prev_reading, 2)
    if "units_consumed" in data:
        supplied_units = _parse_counter(data["units_consumed"])
        if supplied_units is None or round(supplied_units, 2) != units_consumed:
            return jsonify({"error": "units_consumed must equal current_reading minus previous_reading."}), 400

    meter_event_flag = _parse_event_flag(
        data.get("meter_event_flag", reading.meter_event_flag)
    )
    if meter_event_flag is None:
        return jsonify({"error": "meter_event_flag must be 0 or 1."}), 400

    linked_bills = Bill.query.filter_by(reading_id=reading.id).all()
    if any(
        not bill.is_demo_billing or bill.payment_status != "Unpaid"
        for bill in linked_bills
    ):
        return jsonify({
            "error": "This reading cannot be edited because it is linked to a paid or non-demonstration bill."
        }), 409

    reading.reading_date = reading_date
    reading.previous_reading = prev_reading
    reading.current_reading = curr_reading
    reading.units_consumed = units_consumed
    reading.meter_event_flag = meter_event_flag
    try:
        db.session.flush()
        _refresh_previous_month_units(reading.consumer_db_id)
        _update_linked_demo_bills(reading, linked_bills)
        log_activity(current_user, "Updated Meter Reading", f"Updated reading #{reading.id} ({reading.units_consumed} kWh)")
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "The reading conflicts with existing meter or bill data."}), 409
    return jsonify({"reading": reading.to_dict(), "message": "Reading updated successfully."}), 200


@readings_bp.route("/<int:reading_id>", methods=["DELETE"])
@role_required("admin")
def delete_reading(reading_id):
    current_user = get_current_user()
    reading = db.session.get(MeterReading, reading_id)
    if not reading:
        return jsonify({"error": "Meter reading not found."}), 404

    consumer_db_id = reading.consumer_db_id
    # Keep bill and detection history while detaching it from the deleted reading.
    Bill.query.filter_by(reading_id=reading.id).update(
        {Bill.reading_id: None}, synchronize_session=False
    )
    DetectionResult.query.filter_by(reading_id=reading.id).update(
        {DetectionResult.reading_id: None}, synchronize_session=False
    )
    db.session.delete(reading)
    db.session.flush()
    _refresh_previous_month_units(consumer_db_id)
    log_activity(current_user, "Deleted Meter Reading", f"Deleted reading #{reading_id}")
    db.session.commit()
    return jsonify({"message": "Meter reading deleted; related billing and detection history was preserved."}), 200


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
