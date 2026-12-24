"""Secure one-time CLI helper to provision a personal Admin account without touching demo users."""
import getpass
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app import create_app
from app.extensions import db
from app.models import User


def main():
    app = create_app()
    with app.app_context():
        existing = User.query.filter(User.role == "admin", User.email != "admin@smartgrid.ai").first()
        if existing:
            print(f"Personal admin already exists: {existing.email}")
            sys.exit(1)

        full_name = input("Full Name: ").strip()
        email = input("Personal Admin Email: ").strip().lower()
        password = getpass.getpass("Password (min 8 chars): ")

        if not full_name or not email or len(password) < 8:
            print("Valid full name, email, and password (8+ chars) are required.")
            sys.exit(1)
        if User.query.filter_by(email=email).first():
            print("An account with this email already exists.")
            sys.exit(1)

        admin_user = User(
            user_code="ADM-101",
            full_name=full_name,
            email=email,
            role="admin",
            is_active=True,
            email_verified=True,
        )
        admin_user.set_password(password)
        db.session.add(admin_user)
        db.session.commit()
        print(f"Personal Admin created: {email} ({admin_user.user_code})")


if __name__ == "__main__":
    main()
