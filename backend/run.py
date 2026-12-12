import os
from app import create_app
from app.services.seed_service import seed_database

app = create_app()

with app.app_context():
    seed_database()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)
