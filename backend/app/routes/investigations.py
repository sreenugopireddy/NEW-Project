import os
from datetime import datetime, timezone
from flask import Blueprint, request, jsonify, current_app, send_from_directory
from werkzeug.utils import secure_filename
from app.extensions import db
from app.models import Investigation, InvestigationUpdate, Officer
from app.utils.auth_utils import role_required, get_current_user
from app.utils.audit import log_activity, create_notification, notify_admins

investigations_bp = Blueprint("investigations", __name__)
ALLOWED_EVIDENCE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".pdf", ".txt", ".csv", ".doc", ".docx"}


def _officer_is_assigned(current_user, case):
    return (
        current_user.role != "officer"
        or (
            current_user.officer_profile is not None
            and case.officer_db_id == current_user.officer_profile.id
        )
    )


def _record_case_update(case, actor, event_type, previous_status=None, evidence_file=None):
    db.session.add(InvestigationUpdate(
        investigation_id=case.id,
        actor_user_id=actor.id if actor else None,
        event_type=event_type,
        previous_status=previous_status,
        status=case.status,
        notes=case.notes,
        inspection_report=case.inspection_report,
        evidence_file=evidence_file,
    ))


@investigations_bp.route("", methods=["GET"])
@role_required("admin", "officer")
def list_investigations():
    current_user = get_current_user()
    status_filter = (request.args.get("status") or "").strip()

    query = Investigation.query
    if current_user.role == "officer":
        if not current_user.officer_profile:
            return jsonify({"investigations": []}), 200
        query = query.filter(Investigation.officer_db_id == current_user.officer_profile.id)

    if status_filter:
        query = query.filter(Investigation.status == status_filter)

    cases = query.order_by(Investigation.created_at.desc()).all()
    return jsonify({"investigations": [c.to_dict() for c in cases]}), 200


@investigations_bp.route("/<int:case_id>", methods=["GET"])
@role_required("admin", "officer")
def get_investigation(case_id):
    current_user = get_current_user()
    case = db.session.get(Investigation, case_id)
    if not case:
        return jsonify({"error": "Investigation case not found."}), 404
    if not _officer_is_assigned(current_user, case):
        return jsonify({"error": "Forbidden: case is not assigned to you."}), 403
    return jsonify({"investigation": case.to_dict()}), 200


@investigations_bp.route("/<int:case_id>/history", methods=["GET"])
@role_required("admin", "officer")
def investigation_history(case_id):
    current_user = get_current_user()
    case = db.session.get(Investigation, case_id)
    if not case:
        return jsonify({"error": "Investigation case not found."}), 404
    if not _officer_is_assigned(current_user, case):
        return jsonify({"error": "Forbidden: case is not assigned to you."}), 403

    updates = InvestigationUpdate.query.filter_by(
        investigation_id=case.id
    ).order_by(InvestigationUpdate.created_at.asc(), InvestigationUpdate.id.asc()).all()
    return jsonify({"history": [update.to_dict() for update in updates]}), 200


@investigations_bp.route("/<int:case_id>/assign", methods=["PUT"])
@role_required("admin")
def assign_officer(case_id):
    current_user = get_current_user()
    case = db.session.get(Investigation, case_id)
    if not case:
        return jsonify({"error": "Investigation case not found."}), 404

    data = request.get_json(silent=True) or {}
    officer_db_id = data.get("officer_db_id")
    if not officer_db_id:
        return jsonify({"error": "officer_db_id is required."}), 400

    try:
        officer_db_id = int(officer_db_id)
    except (TypeError, ValueError):
        return jsonify({"error": "officer_db_id must be an integer."}), 400

    officer = db.session.get(Officer, officer_db_id)
    if not officer:
        return jsonify({"error": "Officer not found."}), 404

    previous_status = case.status
    case.officer_db_id = officer.id
    case.status = "Assigned"
    case.assigned_at = datetime.now(timezone.utc)
    _record_case_update(case, current_user, "assigned", previous_status=previous_status)

    create_notification(
        officer.user_id,
        "New Investigation Assigned",
        f"Case {case.case_number} ({case.consumer.consumer_id}) has been assigned to you.",
        "Assignment",
    )
    log_activity(current_user, "Assigned Investigation", f"Assigned {case.case_number} to {officer.full_name}")
    db.session.commit()
    return jsonify({"investigation": case.to_dict(), "message": f"Case assigned to {officer.full_name}."}), 200


@investigations_bp.route("/<int:case_id>/update", methods=["PUT"])
@role_required("admin", "officer")
def update_investigation(case_id):
    current_user = get_current_user()
    case = db.session.get(Investigation, case_id)
    if not case:
        return jsonify({"error": "Investigation case not found."}), 404

    if not _officer_is_assigned(current_user, case):
        return jsonify({"error": "Forbidden: you can only update cases assigned to you."}), 403

    data = request.get_json(silent=True) or {}
    valid_statuses = ("Pending", "Assigned", "Under Investigation", "Reviewed", "Closed")
    if not any(field in data for field in ("status", "notes", "inspection_report")):
        return jsonify({"error": "At least one investigation field must be provided."}), 400
    if "status" in data and data["status"] not in valid_statuses:
        return jsonify({"error": "Invalid investigation status."}), 400
    if "notes" in data and not isinstance(data["notes"], str):
        return jsonify({"error": "Investigation notes must be text."}), 400
    if "inspection_report" in data and not isinstance(data["inspection_report"], str):
        return jsonify({"error": "Inspection report must be text."}), 400

    previous_status = case.status
    if "status" in data:
        case.status = data["status"]
        if case.status == "Closed":
            case.closed_at = datetime.now(timezone.utc)
        elif previous_status == "Closed":
            case.closed_at = None
    if "notes" in data:
        case.notes = data["notes"]
    if "inspection_report" in data:
        case.inspection_report = data["inspection_report"]

    _record_case_update(
        case,
        current_user,
        "updated",
        previous_status=previous_status if previous_status != case.status else None,
    )
    notify_admins(
        "Investigation Updated",
        f"Case {case.case_number} updated to '{case.status}' by {current_user.full_name}.",
        "Investigation",
    )
    log_activity(current_user, "Updated Investigation", f"{case.case_number} -> {case.status}")
    db.session.commit()
    return jsonify({"investigation": case.to_dict(), "message": "Investigation updated successfully."}), 200


@investigations_bp.route("/<int:case_id>/evidence", methods=["POST", "GET"])
@role_required("admin", "officer")
def handle_evidence(case_id):
    current_user = get_current_user()
    case = db.session.get(Investigation, case_id)
    if not case:
        return jsonify({"error": "Investigation case not found."}), 404

    if not _officer_is_assigned(current_user, case):
        return jsonify({"error": "Forbidden: not assigned to this case."}), 403

    evidence_dir = current_app.config["EVIDENCE_FOLDER"]

    if request.method == "GET":
        filename = request.args.get("filename") or case.evidence_file
        if not filename:
            return jsonify({"error": "No evidence file uploaded for this case."}), 404
        if filename != case.evidence_file and not InvestigationUpdate.query.filter_by(
            investigation_id=case.id,
            evidence_file=filename,
        ).first():
            return jsonify({"error": "Evidence file is not attached to this case."}), 404
        return send_from_directory(evidence_dir, filename, as_attachment=True)

    if "file" not in request.files:
        return jsonify({"error": "Evidence file is required."}), 400

    file = request.files["file"]
    if not file.filename:
        return jsonify({"error": "No file selected."}), 400

    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EVIDENCE_EXTENSIONS:
        return jsonify({
            "error": f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EVIDENCE_EXTENSIONS))}"
        }), 400

    filename = secure_filename(f"{case.case_number}_{file.filename}")
    if not filename:
        return jsonify({"error": "The evidence filename is invalid."}), 400
    os.makedirs(evidence_dir, exist_ok=True)
    try:
        with open(os.path.join(evidence_dir, filename), "xb") as evidence_file:
            file.save(evidence_file)
    except FileExistsError:
        return jsonify({
            "error": "A file with this name is already attached to the case. Rename the file and try again."
        }), 409

    case.evidence_file = filename
    _record_case_update(case, current_user, "evidence_uploaded", evidence_file=filename)
    log_activity(current_user, "Uploaded Inspection Evidence", f"Uploaded {filename} for {case.case_number}")
    db.session.commit()
    return jsonify({"investigation": case.to_dict(), "message": "Evidence uploaded successfully."}), 200
