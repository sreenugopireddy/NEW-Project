from flask import Blueprint, request, jsonify
from app.extensions import db
from app.models import Complaint, Officer
from app.utils.auth_utils import role_required, get_current_user
from app.utils.audit import log_activity, create_notification, notify_admins

complaints_bp = Blueprint("complaints", __name__)


@complaints_bp.route("", methods=["GET"])
@role_required("admin", "officer", "consumer")
def list_complaints():
    current_user = get_current_user()
    query = Complaint.query
    if current_user.role == "consumer":
        if not current_user.consumer_profile:
            return jsonify({"complaints": []}), 200
        query = query.filter(Complaint.consumer_db_id == current_user.consumer_profile.id)
    elif current_user.role == "officer":
        if not current_user.officer_profile:
            return jsonify({"complaints": []}), 200
        query = query.filter(Complaint.assigned_officer_id == current_user.officer_profile.id)

    complaints = query.order_by(Complaint.created_at.desc()).all()
    return jsonify({"complaints": [c.to_dict() for c in complaints]}), 200


@complaints_bp.route("", methods=["POST"])
@role_required("consumer")
def create_complaint():
    current_user = get_current_user()
    consumer = current_user.consumer_profile
    if not consumer:
        return jsonify({"error": "Consumer profile not found."}), 404

    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A complaint object is required."}), 400
    category = data.get("category", "Billing Discrepancy")
    subject = data.get("subject", "")
    description = data.get("description", "")
    if not all(isinstance(value, str) for value in (category, subject, description)):
        return jsonify({"error": "Category, subject, and description must be text."}), 400
    category, subject, description = category.strip(), subject.strip(), description.strip()

    if category not in ("Billing Discrepancy", "Meter Accuracy", "Power Fluctuation", "Other"):
        return jsonify({"error": "Choose a valid complaint category."}), 400
    if not subject or not description:
        return jsonify({"error": "Subject and description are required."}), 400
    if len(subject) > 160 or len(description) > 2000:
        return jsonify({"error": "Subject must be 160 characters or fewer and description 2,000 or fewer."}), 400

    next_num = Complaint.query.count() + 5001
    ticket = f"CMP-{next_num}"
    complaint = Complaint(
        ticket_number=ticket,
        consumer_db_id=consumer.id,
        category=category,
        subject=subject,
        description=description,
        status="Open",
    )
    db.session.add(complaint)
    notify_admins(
        "New Consumer Complaint",
        f"Ticket {ticket} submitted by {consumer.full_name} ({category}).",
        "Complaint",
    )
    log_activity(current_user, "Submitted Complaint", f"Ticket {ticket}: {subject}")
    db.session.commit()
    return jsonify({"complaint": complaint.to_dict(), "message": "Complaint submitted successfully."}), 201


@complaints_bp.route("/<int:complaint_id>", methods=["PUT"])
@role_required("admin")
def update_complaint(complaint_id: int):
    current_user = get_current_user()
    complaint = db.session.get(Complaint, complaint_id)
    if not complaint:
        return jsonify({"error": "Complaint not found."}), 404
    data = request.get_json(silent=True) or {}

    if "status" in data and data["status"] in ("Open", "In Progress", "Resolved", "Closed"):
        complaint.status = data["status"]
    if "admin_response" in data:
        complaint.admin_response = data["admin_response"]
    if "assigned_officer_id" in data and data["assigned_officer_id"]:
        officer = db.session.get(Officer, int(data["assigned_officer_id"]))
        if officer:
            complaint.assigned_officer_id = officer.id

    if complaint.consumer and complaint.consumer.user_id:
        create_notification(
            complaint.consumer.user_id,
            "Complaint Status Updated",
            f"Your complaint {complaint.ticket_number} is now '{complaint.status}'.",
            "Complaint",
        )
    log_activity(current_user, "Updated Complaint", f"{complaint.ticket_number} -> {complaint.status}")
    db.session.commit()
    return jsonify({"complaint": complaint.to_dict(), "message": "Complaint updated successfully."}), 200
