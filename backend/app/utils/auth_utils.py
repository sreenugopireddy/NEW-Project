from functools import wraps
from flask import jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity, get_jwt
from app.extensions import db
from app.models import Investigation, User


def get_assigned_consumer_ids(user):
    """Return consumer IDs covered by an officer's assigned investigation cases."""
    officer = user.officer_profile if user and user.role == "officer" else None
    if not officer:
        return []
    return db.session.query(Investigation.consumer_db_id).filter(
        Investigation.officer_db_id == officer.id
    ).distinct()


def role_required(*allowed_roles):
    """Decorator that verifies JWT and enforces backend role-based access control."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            claims = get_jwt()
            user_id = int(get_jwt_identity())
            user = db.session.get(User, user_id)
            if not user or not user.is_active:
                return jsonify({"error": "Account is inactive or not found"}), 401
            # Never trust frontend claims alone; check actual DB user role
            if user.role not in allowed_roles or claims.get("role") != user.role:
                return jsonify({"error": "Forbidden: insufficient permissions"}), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def get_current_user():
    verify_jwt_in_request()
    user_id = int(get_jwt_identity())
    return db.session.get(User, user_id)
