from flask import request
from app.extensions import db
from app.models import ActivityLog, Notification, User


def log_activity(user, action: str, details: str = ""):
    actor_name = user.full_name if user else "System"
    user_id = user.id if user else None
    ip_address = request.remote_addr if request else None
    entry = ActivityLog(
        user_id=user_id,
        actor_name=actor_name,
        action=action,
        details=details,
        ip_address=ip_address,
    )
    db.session.add(entry)


def create_notification(user_id: int, title: str, message: str, category: str = "System"):
    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        category=category,
    )
    db.session.add(notif)


def notify_admins(title: str, message: str, category: str = "System"):
    admins = User.query.filter_by(role="admin", is_active=True).all()
    for admin in admins:
        create_notification(admin.id, title, message, category)
