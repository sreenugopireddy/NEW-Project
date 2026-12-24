import hashlib
import secrets
from datetime import date, datetime, timedelta, timezone
from flask import Blueprint, request, jsonify, current_app
from sqlalchemy import or_
from app.extensions import db
from app.models import User, Consumer, Officer, Investigation, PasswordResetToken
from app.utils.auth_utils import role_required, get_current_user, get_assigned_consumer_ids
from app.utils.audit import log_activity
from app.utils.email_service import send_email

consumers_bp = Blueprint("consumers", __name__)


@consumers_bp.route("", methods=["GET"])
@role_required("admin", "officer")
def list_consumers():
    current_user = get_current_user()
    search = (request.args.get("search") or "").strip()
    connection_type = (request.args.get("connection_type") or "").strip()
    status = (request.args.get("status") or "").strip()

    query = Consumer.query
    if current_user.role == "officer":
        query = query.filter(Consumer.id.in_(get_assigned_consumer_ids(current_user)))
    if search:
        like_term = f"%{search}%"
        query = query.filter(
            or_(
                Consumer.consumer_id.ilike(like_term),
                Consumer.full_name.ilike(like_term),
                Consumer.email.ilike(like_term),
                Consumer.meter_number.ilike(like_term),
                Consumer.phone.ilike(like_term),
            )
        )
    if connection_type:
        query = query.filter(Consumer.connection_type == connection_type)
    if status:
        query = query.filter(Consumer.status == status)

    consumers = query.order_by(Consumer.id.desc()).all()
    return jsonify({"consumers": [c.to_dict() for c in consumers]}), 200


@consumers_bp.route("/<int:consumer_db_id>", methods=["GET"])
@role_required("admin", "officer", "consumer")
def get_consumer(consumer_db_id):
    current_user = get_current_user()
    consumer = db.session.get(Consumer, consumer_db_id)
    if not consumer:
        return jsonify({"error": "Consumer not found."}), 404
    if current_user.role == "consumer" and consumer.user_id != current_user.id:
        return jsonify({"error": "Forbidden: cannot view another consumer's record"}), 403
    if current_user.role == "officer":
        if not current_user.officer_profile or not Investigation.query.filter_by(
            officer_db_id=current_user.officer_profile.id,
            consumer_db_id=consumer.id,
        ).first():
            return jsonify({"error": "Forbidden: consumer is not part of an assigned case"}), 403
    return jsonify({"consumer": consumer.to_dict()}), 200


@consumers_bp.route("/me", methods=["GET", "PUT"])
@role_required("consumer")
def my_consumer_profile():
    current_user = get_current_user()
    consumer = Consumer.query.filter_by(user_id=current_user.id).first_or_404()
    if request.method == "GET":
        return jsonify({"consumer": consumer.to_dict()}), 200

    data = request.get_json(silent=True) or {}
    if "full_name" in data and data["full_name"].strip():
        consumer.full_name = data["full_name"].strip()
        current_user.full_name = consumer.full_name
    if "phone" in data and data["phone"].strip():
        consumer.phone = data["phone"].strip()
    if "address" in data and data["address"].strip():
        consumer.address = data["address"].strip()
    log_activity(current_user, "Updated Consumer Profile", f"Updated profile for {consumer.consumer_id}")
    db.session.commit()
    return jsonify({"consumer": consumer.to_dict(), "message": "Profile updated successfully."}), 200


@consumers_bp.route("", methods=["POST"])
@role_required("admin")
def create_consumer():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    phone = (data.get("phone") or "").strip()
    address = (data.get("address") or "").strip()
    meter_number = (data.get("meter_number") or "").strip().upper()
    connection_type = (data.get("connection_type") or "Residential").strip()
    sanctioned_load = float(data.get("sanctioned_load") or 5.0)
    reg_date_str = data.get("registration_date")
    password = data.get("password") or "Consumer@123"

    if not all([full_name, email, phone, address, meter_number]):
        return jsonify({"error": "Full name, email, phone, address, and meter number are required."}), 400

    if connection_type not in ("Residential", "Commercial", "Industrial"):
        return jsonify({"error": "Invalid connection type."}), 400

    if Consumer.query.filter_by(email=email).first() or User.query.filter_by(email=email).first():
        return jsonify({"error": "Email already registered."}), 409

    if Consumer.query.filter_by(meter_number=meter_number).first():
        return jsonify({"error": "Meter number already exists."}), 409

    next_num = Consumer.query.count() + 1001
    consumer_code = (data.get("consumer_id") or f"CON-{next_num}").strip().upper()
    while Consumer.query.filter_by(consumer_id=consumer_code).first():
        next_num += 1
        consumer_code = f"CON-{next_num}"

    reg_date = date.today()
    if reg_date_str:
        try:
            reg_date = datetime.strptime(reg_date_str, "%Y-%m-%d").date()
        except ValueError:
            return jsonify({"error": "Invalid registration_date format (YYYY-MM-DD)."}), 400

    user = User(
        user_code=consumer_code,
        full_name=full_name,
        email=email,
        role="consumer",
        is_active=True,
    )
    user.set_password(password)
    db.session.add(user)
    db.session.flush()

    consumer = Consumer(
        consumer_id=consumer_code,
        user_id=user.id,
        full_name=full_name,
        email=email,
        phone=phone,
        address=address,
        meter_number=meter_number,
        connection_type=connection_type,
        sanctioned_load=sanctioned_load,
        registration_date=reg_date,
        status="Active",
    )
    db.session.add(consumer)
    log_activity(current_user, "Created Consumer", f"Added consumer {consumer_code} ({full_name})")
    db.session.commit()

    return jsonify({"consumer": consumer.to_dict(), "message": "Consumer created successfully."}), 201


@consumers_bp.route("/<int:consumer_db_id>", methods=["PUT"])
@role_required("admin")
def update_consumer(consumer_db_id):
    current_user = get_current_user()
    consumer = db.session.get(Consumer, consumer_db_id)
    if not consumer:
        return jsonify({"error": "Consumer not found."}), 404
    data = request.get_json(silent=True) or {}

    if "email" in data:
        new_email = data["email"].strip().lower()
        existing = Consumer.query.filter(Consumer.email == new_email, Consumer.id != consumer.id).first()
        if existing:
            return jsonify({"error": "Email already in use by another consumer."}), 409
        consumer.email = new_email
        if consumer.user:
            consumer.user.email = new_email

    if "meter_number" in data:
        new_meter = data["meter_number"].strip().upper()
        existing = Consumer.query.filter(Consumer.meter_number == new_meter, Consumer.id != consumer.id).first()
        if existing:
            return jsonify({"error": "Meter number already in use."}), 409
        consumer.meter_number = new_meter

    if "full_name" in data and data["full_name"].strip():
        consumer.full_name = data["full_name"].strip()
        if consumer.user:
            consumer.user.full_name = consumer.full_name
    if "phone" in data:
        consumer.phone = data["phone"].strip()
    if "address" in data:
        consumer.address = data["address"].strip()
    if "connection_type" in data and data["connection_type"] in ("Residential", "Commercial", "Industrial"):
        consumer.connection_type = data["connection_type"]
    if "sanctioned_load" in data:
        consumer.sanctioned_load = float(data["sanctioned_load"])
    if "status" in data:
        consumer.status = data["status"]

    log_activity(current_user, "Updated Consumer", f"Updated consumer {consumer.consumer_id}")
    db.session.commit()
    return jsonify({"consumer": consumer.to_dict(), "message": "Consumer updated successfully."}), 200


@consumers_bp.route("/<int:consumer_db_id>", methods=["DELETE"])
@role_required("admin")
def delete_consumer(consumer_db_id):
    current_user = get_current_user()
    consumer = db.session.get(Consumer, consumer_db_id)
    if not consumer:
        return jsonify({"error": "Consumer not found."}), 404
    cid = consumer.consumer_id
    user = consumer.user
    db.session.delete(consumer)
    if user:
        db.session.delete(user)
    log_activity(current_user, "Deleted Consumer", f"Deleted consumer {cid}")
    db.session.commit()
    return jsonify({"message": f"Consumer {cid} deleted successfully."}), 200


# Admin-only Officer management
@consumers_bp.route("/officers", methods=["GET"])
@role_required("admin")
def list_officers():
    officers = Officer.query.order_by(Officer.id.asc()).all()
    return jsonify({"officers": [o.to_dict() for o in officers]}), 200


@consumers_bp.route("/officers", methods=["POST"])
@role_required("admin")
def create_officer():
    current_user = get_current_user()
    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    phone = (data.get("phone") or "").strip()
    zone = (data.get("zone") or "North Zone").strip()
    designation = (data.get("designation") or "Field Inspection Officer").strip()
    provided_password = data.get("password") or ""
    invite_mode = not bool(provided_password.strip())
    initial_password = provided_password if not invite_mode else secrets.token_urlsafe(24)

    if not all([full_name, email, phone]):
        return jsonify({"error": "Full name, email, and phone are required."}), 400
    if User.query.filter_by(email=email).first():
        return jsonify({"error": "Email already exists."}), 409

    next_num = Officer.query.count() + 101
    officer_code = f"OFF-{next_num}"
    while Officer.query.filter_by(officer_id=officer_code).first():
        next_num += 1
        officer_code = f"OFF-{next_num}"

    user = User(
        user_code=officer_code,
        full_name=full_name,
        email=email,
        role="officer",
        is_active=True,
        email_verified=True,
    )
    user.set_password(initial_password)
    db.session.add(user)
    db.session.flush()

    officer = Officer(
        officer_id=officer_code,
        user_id=user.id,
        full_name=full_name,
        email=email,
        phone=phone,
        zone=zone,
        designation=designation,
    )
    db.session.add(officer)

    invite_setup_path = None
    invite_email_sent = False
    if invite_mode:
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        db.session.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=token_hash,
                expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
            )
        )
        invite_setup_path = f"/reset-password?token={raw_token}"
        frontend_url = (current_app.config.get("FRONTEND_URL") or "http://localhost:5176").rstrip("/")
        setup_url = f"{frontend_url}{invite_setup_path}"
        ok, _err = send_email(
            email,
            "SmartGrid AI Officer Account Invitation",
            f"Hello {full_name},\n\nAn administrator has created your SmartGrid AI Officer account ({officer_code}).\nSet your password using this single-use link:\n{setup_url}\n",
        )
        invite_email_sent = ok

    log_activity(current_user, "Created Officer", f"Admin provisioned officer {officer_code} ({full_name})")
    db.session.commit()
    resp = {"officer": officer.to_dict(), "message": "Officer created successfully."}
    if invite_setup_path:
        resp["invite_setup_path"] = invite_setup_path
        resp["invite_email_sent"] = invite_email_sent
    return jsonify(resp), 201
