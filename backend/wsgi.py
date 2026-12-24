"""Production WSGI entry point for Gunicorn (Linux) or Waitress (Windows)."""
import os
from app import create_app

app = create_app()

if __name__ == "__main__":
    from waitress import serve

    port = int(os.environ.get("PORT", 5000))
    serve(app, host="0.0.0.0", port=port)
