from datetime import date
from flask import Blueprint, request, jsonify
from flask_jwt_extended import create_access_token, jwt_required, get_jwt_identity
from sqlalchemy import or_
from app.extensions import db
from app.models import User, Consumer, Officer
from app.utils.audit import log_activity

auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    identifier = (data.get("identifier") or data.get("email") or "").strip()
    password = data.get("password") or ""
    selected_role = (data.get("role") or "").strip().lower()

    if not identifier or not password:
        return jsonify({"error": "Email/User ID and password are required."}), 400

    user = User.query.filter(
        or_(User.email.ilike(identifier), User.user_code.ilike(identifier))
    ).first()

    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid credentials. Please check your email/ID and password."}), 401

    if not user.is_active:
        return jsonify({"error": "This account has been deactivated. Contact administrator."}), 403

    # Verify role matches actual authenticated user's role in DB
    if selected_role and user.role != selected_role:
        return jsonify({
            "error": f"Role mismatch: This account is registered as '{user.role}', not '{selected_role}'."
        }), 403

    access_token = create_access_token(
        identity=str(user.id),
        additional_claims={"role": user.role, "user_code": user.user_code},
    )

    profile = None
    if user.role == "consumer" and user.consumer_profile:
        profile = user.consumer_profile.to_dict()
    elif user.role == "officer" and user.officer_profile:
        profile = user.officer_profile.to_dict()

    log_activity(user, "User Login", f"{user.role.capitalize()} logged in ({user.email})")
    db.session.commit()

    return jsonify({
        "access_token": access_token,
        "user": user.to_dict(),
        "profile": profile,
    }), 200


@auth_bp.route("/register", methods=["POST"])
def register_consumer():
    """Public registration is restricted strictly to consumers."""
    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    phone = (data.get("phone") or "").strip()
    address = (data.get("address") or "").strip()
    meter_number = (data.get("meter_number") or "").strip().upper()
    connection_type = (data.get("connection_type") or "Residential").strip()
    sanctioned_load = float(data.get("sanctioned_load") or 5.0)

    if not all([full_name, email, password, phone, address]):
        return jsonify({"error": "Full name, email, password, phone, and address are required."}), 400

    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters long."}), 400

    if connection_type not in ("Residential", "Commercial", "Industrial"):
        return jsonify({"error": "Connection type must be Residential, Commercial, or Industrial."}), 400

    if User.query.filter_by(email=email).first():
        return jsonify({"error": "An account with this email already exists."}), 409

    # Generate unique consumer code and meter number if not provided
    next_num = Consumer.query.count() + 1001
    consumer_code = f"CON-{next_num}"
    while Consumer.query.filter_by(consumer_id=consumer_code).first():
        next_num += 1
        consumer_code = f"CON-{next_num}"

    if not meter_number:
        meter_number = f"MTR-{next_num:05d}"
    if Consumer.query.filter_by(meter_number=meter_number).first():
        return jsonify({"error": "Meter number is already registered."}), 409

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
        registration_date=date.today(),
        status="Active",
    )
    db.session.add(consumer)
    log_activity(user, "Consumer Registration", f"New consumer registered: {consumer_code}")
    db.session.commit()

    access_token = create_access_token(
        identity=str(user.id),
        additional_claims={"role": "consumer", "user_code": user.user_code},
    )

    return jsonify({
        "message": "Consumer account registered successfully.",
        "access_token": access_token,
        "user": user.to_dict(),
        "profile": consumer.to_dict(),
    }), 201


@auth_bp.route("/me", methods=["GET"])
@jwt_required()
def me():
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    profile = None
    if user.role == "consumer" and user.consumer_profile:
        profile = user.consumer_profile.to_dict()
    elif user.role == "officer" and user.officer_profile:
        profile = user.officer_profile.to_dict()

    return jsonify({"user": user.to_dict(), "profile": profile}), 200


@auth_bp.route("/forgot-password", methods=["POST"])
def forgot_password():
    """Demonstration password reset request endpoint."""
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    if not email:
        return jsonify({"error": "Email is required."}), 400
    user = User.query.filter_by(email=email).first()
    # Always return generic message for security
    if user:
        log_activity(user, "Password Reset Requested", f"Reset requested for {email}")
        db.session.commit()
    return jsonify({
        "message": "If an account exists for that email, password reset instructions have been logged by the administrator."
    }), 200
