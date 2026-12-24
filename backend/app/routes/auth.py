import hashlib
import math
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import (
    create_access_token,
    create_refresh_token,
    jwt_required,
    get_jwt_identity,
)
from sqlalchemy import or_
from app.extensions import db
from app.models import (
    User,
    Consumer,
    PasswordResetToken,
    EmailVerificationToken,
)
from app.utils.audit import log_activity
from app.utils.auth_utils import role_required
from app.utils.email_service import send_email, smtp_configuration_status
from app.utils.rate_limit import rate_limit

auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/email-status", methods=["GET"])
@role_required("admin")
def email_status():
    return jsonify(smtp_configuration_status()), 200


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


DEMO_ACCOUNT_EMAILS = {
    "admin@smartgrid.ai",
    "officer@smartgrid.ai",
    "consumer@smartgrid.ai",
    "ananya@smartgrid.ai",
}


@auth_bp.route("/demo-status", methods=["GET"])
def demo_status():
    return jsonify({
        "demo_accounts_enabled": bool(current_app.config.get("DEMO_ACCOUNTS_ENABLED", False)),
    }), 200


@auth_bp.route("/setup-admin", methods=["POST"])
@rate_limit(max_requests=5, window_seconds=300, key_prefix="auth_setup_admin")
def setup_personal_admin():
    """One-time secure creation of a personal Admin account (requires ADMIN_SETUP_TOKEN)."""
    configured_token = (current_app.config.get("ADMIN_SETUP_TOKEN") or "").strip()
    data = request.get_json(silent=True) or {}
    provided_token = (
        request.headers.get("X-Admin-Setup-Token")
        or data.get("setup_token")
        or ""
    ).strip()

    if not configured_token or not secrets.compare_digest(provided_token, configured_token):
        return jsonify({"error": "Invalid or unconfigured admin setup token."}), 403

    existing_personal_admin = User.query.filter(
        User.role == "admin",
        User.email != "admin@smartgrid.ai",
    ).first()
    if existing_personal_admin:
        return jsonify({"error": "One-time personal admin setup has already been completed."}), 409

    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not full_name or not email or not password:
        return jsonify({"error": "full_name, email, and password are required."}), 400
    if len(password) < 8:
        return jsonify({"error": "Admin password must be at least 8 characters long."}), 400
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return jsonify({"error": "Enter a valid email address."}), 400
    if User.query.filter_by(email=email).first():
        return jsonify({"error": "An account with this email already exists."}), 409

    next_num = User.query.filter_by(role="admin").count() + 101
    admin_code = f"ADM-{next_num}"
    while User.query.filter_by(user_code=admin_code).first():
        next_num += 1
        admin_code = f"ADM-{next_num}"

    admin_user = User(
        user_code=admin_code,
        full_name=full_name,
        email=email,
        role="admin",
        is_active=True,
        email_verified=True,
    )
    admin_user.set_password(password)
    db.session.add(admin_user)
    db.session.flush()
    log_activity(admin_user, "Personal Admin Provisioned", f"One-time setup completed for {email}")
    db.session.commit()
    return jsonify({"user": admin_user.to_dict(), "message": "Personal admin account created."}), 201


@auth_bp.route("/login", methods=["POST"])
@rate_limit(max_requests=15, window_seconds=60, key_prefix="auth_login")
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

    if user.email.lower() in DEMO_ACCOUNT_EMAILS and not current_app.config.get("DEMO_ACCOUNTS_ENABLED", True):
        return jsonify({"error": "Demo accounts are disabled in production mode."}), 403

    # Verify role matches actual authenticated user's role in DB
    if selected_role and user.role != selected_role:
        return jsonify({
            "error": f"Role mismatch: This account is registered as '{user.role}', not '{selected_role}'."
        }), 403

    access_token = create_access_token(
        identity=str(user.id),
        additional_claims={"role": user.role, "user_code": user.user_code},
    )
    refresh_token = create_refresh_token(identity=str(user.id))

    profile = None
    if user.role == "consumer" and user.consumer_profile:
        profile = user.consumer_profile.to_dict()
    elif user.role == "officer" and user.officer_profile:
        profile = user.officer_profile.to_dict()

    log_activity(user, "User Login", f"{user.role.capitalize()} logged in ({user.email})")
    db.session.commit()

    return jsonify({
        "access_token": access_token,
        "refresh_token": refresh_token,
        "user": user.to_dict(),
        "profile": profile,
    }), 200


@auth_bp.route("/refresh", methods=["POST"])
@jwt_required(refresh=True)
def refresh_access_token():
    user_id = get_jwt_identity()
    user = User.query.get(int(user_id)) if user_id else None
    if not user or not user.is_active:
        return jsonify({"error": "User account is inactive or not found."}), 401
    new_access_token = create_access_token(
        identity=str(user.id),
        additional_claims={"role": user.role, "user_code": user.user_code},
    )
    return jsonify({"access_token": new_access_token}), 200


@auth_bp.route("/register", methods=["POST"])
@rate_limit(max_requests=10, window_seconds=60, key_prefix="auth_register")
def register_consumer():
    """Public registration is restricted strictly to consumers."""
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "A registration object is required."}), 400
    for field in ("full_name", "email", "password", "phone", "address", "meter_number", "connection_type"):
        if field in data and not isinstance(data[field], str):
            return jsonify({"error": f"{field.replace('_', ' ').capitalize()} must be text."}), 400
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    phone = (data.get("phone") or "").strip()
    address = (data.get("address") or "").strip()
    meter_number = (data.get("meter_number") or "").strip().upper()
    connection_type = (data.get("connection_type") or "Residential").strip()
    try:
        sanctioned_load = float(data.get("sanctioned_load") or 5.0)
    except (TypeError, ValueError):
        return jsonify({"error": "Sanctioned load must be a valid number."}), 400

    if not all([full_name, email, password, phone, address]):
        return jsonify({"error": "Full name, email, password, phone, and address are required."}), 400

    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters long."}), 400
    if len(full_name) > 120 or len(email) > 120 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return jsonify({"error": "Enter a valid email address and a name up to 120 characters."}), 400
    if (
        len(phone) > 25
        or not re.fullmatch(r"[+0-9\s()-]+", phone)
        or not 7 <= len(re.sub(r"\D", "", phone)) <= 15
    ):
        return jsonify({"error": "Phone number must contain 7 to 15 digits."}), 400
    if len(address) > 255:
        return jsonify({"error": "Address must be 255 characters or fewer."}), 400
    if not math.isfinite(sanctioned_load) or sanctioned_load <= 0:
        return jsonify({"error": "Sanctioned load must be a positive finite number."}), 400
    if len(meter_number) > 40:
        return jsonify({"error": "Meter number must be 40 characters or fewer."}), 400

    if connection_type not in ("Residential", "Commercial", "Industrial"):
        return jsonify({"error": "Connection type must be Residential, Commercial, or Industrial."}), 400

    if User.query.filter_by(email=email).first() or Consumer.query.filter_by(email=email).first():
        return jsonify({"error": "An account with this email already exists."}), 409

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
        email_verified=False,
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

    # Create email verification token
    raw_token = secrets.token_urlsafe(32)
    expiry_hours = int(current_app.config.get("EMAIL_VERIFY_EXPIRY_HOURS", 24))
    ver_token = EmailVerificationToken(
        user_id=user.id,
        token_hash=_hash_token(raw_token),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=expiry_hours),
    )
    db.session.add(ver_token)

    frontend_url = current_app.config.get("FRONTEND_URL", "http://localhost:5176").rstrip("/")
    verify_link = f"{frontend_url}/verify-email?token={raw_token}"
    email_sent, email_err = send_email(
        to_email=email,
        subject="Verify your SmartGrid AI Email Address",
        html_body=(
            f"<p>Hello {full_name},</p>"
            f"<p>Thank you for registering with <strong>SmartGrid AI</strong>.</p>"
            f"<p>Please verify your email address using this link (valid for {expiry_hours} hours):</p>"
            f"<p><a href='{verify_link}'>{verify_link}</a></p>"
        ),
        text_body=f"Verify your SmartGrid AI email: {verify_link}",
    )

    log_activity(user, "Consumer Registration", f"New consumer registered: {consumer_code} (email_sent={email_sent})")
    db.session.commit()

    access_token = create_access_token(
        identity=str(user.id),
        additional_claims={"role": "consumer", "user_code": user.user_code},
    )

    return jsonify({
        "message": "Consumer account registered successfully.",
        "email_sent": email_sent,
        "email_notice": (
            "A verification link has been sent to your email."
            if email_sent
            else f"Account created, but verification email could not be sent: {email_err}"
        ),
        "access_token": access_token,
        "user": user.to_dict(),
        "profile": consumer.to_dict(),
    }), 201


@auth_bp.route("/verify-email", methods=["POST"])
def verify_email():
    data = request.get_json(silent=True) or {}
    raw_token = (data.get("token") or "").strip()
    if not raw_token:
        return jsonify({"error": "Verification token is required."}), 400

    record = EmailVerificationToken.query.filter_by(token_hash=_hash_token(raw_token)).first()
    if not record:
        return jsonify({"error": "Invalid verification token."}), 400
    if record.used_at is not None:
        return jsonify({"error": "This verification link has already been used."}), 400
    if _as_utc(record.expires_at) < datetime.now(timezone.utc):
        return jsonify({"error": "This verification link has expired. Please request a new one."}), 400

    user = db.session.get(User, record.user_id)
    if not user:
        return jsonify({"error": "User account not found."}), 404

    user.email_verified = True
    record.used_at = datetime.now(timezone.utc)
    log_activity(user, "Email Verified", f"Verified email {user.email}")
    db.session.commit()
    return jsonify({"message": "Email address verified successfully."}), 200


@auth_bp.route("/resend-verification", methods=["POST"])
@jwt_required()
@rate_limit(max_requests=5, window_seconds=120, key_prefix="auth_resend_verify")
def resend_verification():
    user_id = int(get_jwt_identity())
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found."}), 404
    if user.email_verified:
        return jsonify({"message": "Your email address is already verified."}), 200

    raw_token = secrets.token_urlsafe(32)
    expiry_hours = int(current_app.config.get("EMAIL_VERIFY_EXPIRY_HOURS", 24))
    ver_token = EmailVerificationToken(
        user_id=user.id,
        token_hash=_hash_token(raw_token),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=expiry_hours),
    )
    db.session.add(ver_token)

    frontend_url = current_app.config.get("FRONTEND_URL", "http://localhost:5176").rstrip("/")
    verify_link = f"{frontend_url}/verify-email?token={raw_token}"
    email_sent, email_err = send_email(
        to_email=user.email,
        subject="Verify your SmartGrid AI Email Address",
        html_body=(
            f"<p>Hello {user.full_name},</p>"
            f"<p>Click below to verify your email address (valid for {expiry_hours} hours):</p>"
            f"<p><a href='{verify_link}'>{verify_link}</a></p>"
        ),
        text_body=f"Verify your SmartGrid AI email: {verify_link}",
    )

    if not email_sent:
        db.session.rollback()
        return jsonify({"error": email_err or "Failed to send verification email."}), 503

    log_activity(user, "Resent Verification Email", f"Sent verification link to {user.email}")
    db.session.commit()
    return jsonify({"message": "Verification email sent successfully."}), 200


@auth_bp.route("/forgot-password", methods=["POST"])
@rate_limit(max_requests=5, window_seconds=120, key_prefix="auth_forgot")
def forgot_password():
    """Generate a single-use, expiring password reset token and send via SMTP."""
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    if not email:
        return jsonify({"error": "Email is required."}), 400

    user = User.query.filter_by(email=email).first()
    if not user:
        # Safe generic response when user does not exist
        return jsonify({
            "message": "If an account exists for that email, a password reset link has been sent."
        }), 200

    raw_token = secrets.token_urlsafe(32)
    expiry_mins = int(current_app.config.get("PASSWORD_RESET_EXPIRY_MINUTES", 30))
    reset_entry = PasswordResetToken(
        user_id=user.id,
        token_hash=_hash_token(raw_token),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=expiry_mins),
    )
    db.session.add(reset_entry)

    frontend_url = current_app.config.get("FRONTEND_URL", "http://localhost:5176").rstrip("/")
    reset_link = f"{frontend_url}/reset-password?token={raw_token}"
    email_sent, email_err = send_email(
        to_email=user.email,
        subject="SmartGrid AI — Password Reset Request",
        html_body=(
            f"<p>Hello {user.full_name},</p>"
            f"<p>A password reset was requested for your SmartGrid AI account.</p>"
            f"<p>Use this single-use link within {expiry_mins} minutes:</p>"
            f"<p><a href='{reset_link}'>{reset_link}</a></p>"
            f"<p>If you did not request this, you can safely ignore this email.</p>"
        ),
        text_body=f"Reset your SmartGrid AI password (valid {expiry_mins} mins): {reset_link}",
    )

    if not email_sent:
        db.session.rollback()
        return jsonify({"error": email_err or "SMTP email delivery failed."}), 503

    log_activity(user, "Password Reset Sent", f"Reset email delivered to {email}")
    db.session.commit()
    return jsonify({
        "message": "If an account exists for that email, a password reset link has been sent."
    }), 200


@auth_bp.route("/reset-password", methods=["POST"])
@rate_limit(max_requests=10, window_seconds=120, key_prefix="auth_reset")
def reset_password():
    data = request.get_json(silent=True) or {}
    raw_token = (data.get("token") or "").strip()
    new_password = data.get("new_password") or ""

    if not raw_token or not new_password:
        return jsonify({"error": "Reset token and new password are required."}), 400
    if len(new_password) < 6:
        return jsonify({"error": "New password must be at least 6 characters long."}), 400

    record = PasswordResetToken.query.filter_by(token_hash=_hash_token(raw_token)).first()
    if not record:
        return jsonify({"error": "Invalid password reset token."}), 400
    if record.used_at is not None:
        return jsonify({"error": "This password reset link has already been used."}), 400
    if _as_utc(record.expires_at) < datetime.now(timezone.utc):
        return jsonify({"error": "This password reset link has expired."}), 400

    user = db.session.get(User, record.user_id)
    if not user:
        return jsonify({"error": "User account not found."}), 404

    user.set_password(new_password)
    record.used_at = datetime.now(timezone.utc)
    log_activity(user, "Password Reset Completed", f"Password reset via token for {user.email}")
    db.session.commit()
    return jsonify({"message": "Password has been reset successfully. You may now sign in."}), 200


@auth_bp.route("/change-password", methods=["POST"])
@jwt_required()
def change_password():
    user_id = int(get_jwt_identity())
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found."}), 404

    data = request.get_json(silent=True) or {}
    current_password = data.get("current_password") or ""
    new_password = data.get("new_password") or ""

    if not current_password or not new_password:
        return jsonify({"error": "Current password and new password are required."}), 400
    if not user.check_password(current_password):
        return jsonify({"error": "Current password is incorrect."}), 400
    if len(new_password) < 6:
        return jsonify({"error": "New password must be at least 6 characters long."}), 400

    user.set_password(new_password)
    log_activity(user, "Changed Password", f"Password changed for {user.email}")
    db.session.commit()
    return jsonify({"message": "Password changed successfully."}), 200


@auth_bp.route("/me", methods=["GET", "PUT"])
@jwt_required()
def me():
    user_id = int(get_jwt_identity())
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    if request.method == "PUT":
        data = request.get_json(silent=True) or {}
        if not isinstance(data, dict):
            return jsonify({"error": "A profile object is required."}), 400
        if user.role == "consumer":
            for field, maximum in (("full_name", 120), ("phone", 25), ("address", 255)):
                if field in data:
                    value = data[field]
                    if not isinstance(value, str) or not value.strip() or len(value.strip()) > maximum:
                        return jsonify({"error": f"{field.replace('_', ' ').capitalize()} is required and must be at most {maximum} characters."}), 400
            if "phone" in data and (
                not re.fullmatch(r"[+0-9\s()-]+", data["phone"])
                or not 7 <= len(re.sub(r"\D", "", data["phone"])) <= 15
            ):
                return jsonify({"error": "Phone number must contain 7 to 15 digits."}), 400
        if "full_name" in data and data["full_name"].strip():
            user.full_name = data["full_name"].strip()
            if user.role == "consumer" and user.consumer_profile:
                user.consumer_profile.full_name = user.full_name
            elif user.role == "officer" and user.officer_profile:
                user.officer_profile.full_name = user.full_name

        if user.role == "officer" and user.officer_profile:
            if "phone" in data and data["phone"].strip():
                user.officer_profile.phone = data["phone"].strip()
            if "zone" in data and data["zone"].strip():
                user.officer_profile.zone = data["zone"].strip()
        elif user.role == "consumer" and user.consumer_profile:
            if "phone" in data and data["phone"].strip():
                user.consumer_profile.phone = data["phone"].strip()
            if "address" in data and data["address"].strip():
                user.consumer_profile.address = data["address"].strip()

        log_activity(user, "Updated Profile", f"Updated profile for {user.email}")
        db.session.commit()

    profile = None
    if user.role == "consumer" and user.consumer_profile:
        profile = user.consumer_profile.to_dict()
    elif user.role == "officer" and user.officer_profile:
        profile = user.officer_profile.to_dict()

    return jsonify({"user": user.to_dict(), "profile": profile}), 200
