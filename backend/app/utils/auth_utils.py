from functools import wraps
from flask import jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity, get_jwt
from app.models import User


def role_required(*allowed_roles):
    """Decorator that verifies JWT and enforces backend role-based access control."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            claims = get_jwt()
            user_id = int(get_jwt_identity())
            user = User.query.get(user_id)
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
    return User.query.get(user_id)
