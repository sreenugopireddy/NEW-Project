from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, send_file
from app.extensions import db
from app.models import Bill, Consumer, MeterReading
from app.utils.auth_utils import role_required, get_current_user
from app.utils.audit import log_activity
from app.services.billing_service import generate_bill_for_reading, generate_bill_pdf

billing_bp = Blueprint("billing", __name__)


@billing_bp.route("", methods=["GET"])
@role_required("admin", "consumer")
def list_bills():
    current_user = get_current_user()
    query = Bill.query
    if current_user.role == "consumer":
        if not current_user.consumer_profile:
            return jsonify({"bills": []}), 200
        query = query.filter(Bill.consumer_db_id == current_user.consumer_profile.id)

    bills = query.order_by(Bill.created_at.desc()).limit(200).all()
    return jsonify({"bills": [b.to_dict() for b in bills]}), 200


@billing_bp.route("/generate", methods=["POST"])
@role_required("admin")
def generate_bill():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}
    reading_id = data.get("reading_id")
    reading = MeterReading.query.get_or_404(int(reading_id))
    bill = generate_bill_for_reading(reading.consumer, reading)
    log_activity(current_user, "Generated Demo Bill", f"Generated {bill.bill_number}")
    db.session.commit()
    return jsonify({"bill": bill.to_dict(), "message": "Demonstration bill generated."}), 201


@billing_bp.route("/<int:bill_id>/pay", methods=["POST"])
@role_required("admin", "consumer")
def pay_bill_demo(bill_id):
    current_user = get_current_user()
    bill = Bill.query.get_or_404(bill_id)
    if current_user.role == "consumer" and (
        not current_user.consumer_profile or bill.consumer_db_id != current_user.consumer_profile.id
    ):
        return jsonify({"error": "Forbidden: cannot access another consumer's bill"}), 403

    bill.payment_status = "Paid"
    bill.paid_at = datetime.now(timezone.utc)
    log_activity(current_user, "Simulated Bill Payment", f"Demo payment recorded for {bill.bill_number}")
    db.session.commit()
    return jsonify({"bill": bill.to_dict(), "message": "Simulated demonstration payment completed."}), 200


@billing_bp.route("/<int:bill_id>/pdf", methods=["GET"])
@role_required("admin", "consumer")
def download_bill_pdf(bill_id):
    current_user = get_current_user()
    bill = Bill.query.get_or_404(bill_id)
    if current_user.role == "consumer" and (
        not current_user.consumer_profile or bill.consumer_db_id != current_user.consumer_profile.id
    ):
        return jsonify({"error": "Forbidden: cannot download another consumer's bill"}), 403

    pdf_buffer = generate_bill_pdf(bill, bill.consumer)
    return send_file(
        pdf_buffer,
        mimetype="application/pdf",
        as_attachment=True,
        download_name=f"{bill.bill_number}.pdf",
    )
