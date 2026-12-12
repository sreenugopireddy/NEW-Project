import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app import create_app
from app.services.seed_service import seed_database

if __name__ == "__main__":
    app = create_app()
    with app.app_context():
        seed_database()
        print("Database initialized, synthetic dataset generated, and ML models trained successfully.")
