import logging
import os
from flask import Flask, jsonify
from flask_cors import CORS
from sqlalchemy import text
from config import Config
from app.extensions import db, jwt
from app.routes.auth import auth_bp
from app.routes.consumers import consumers_bp
from app.routes.readings import readings_bp
from app.routes.billing import billing_bp
from app.routes.datasets import datasets_bp
from app.routes.ml_routes import ml_bp
from app.routes.investigations import investigations_bp
from app.routes.complaints import complaints_bp
from app.routes.notifications import notifications_bp
from app.routes.reports import reports_bp
from app.routes.simulator import simulator_bp
from app.routes.live import live_bp
from app.routes.apspdcl import apspdcl_bp


def _ensure_schema_upgrades():
    """Safely add new columns/indexes to existing SQLite databases without losing data."""
    try:
        if db.engine.dialect.name != "sqlite":
            return
        cols = [row[1] for row in db.session.execute(text("PRAGMA table_info(users)")).fetchall()]
        if "email_verified" not in cols:
            db.session.execute(text("ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT 1"))
            db.session.commit()
    except Exception:
        db.session.rollback()


def create_app(config_class=Config):
    app = Flask(__name__)
    app.config.from_object(config_class)

    os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)
    os.makedirs(app.config["EVIDENCE_FOLDER"], exist_ok=True)
    os.makedirs(app.config["ML_MODELS_FOLDER"], exist_ok=True)

    db.init_app(app)
    jwt.init_app(app)
    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}}, supports_credentials=True)

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(consumers_bp, url_prefix="/api/consumers")
    app.register_blueprint(readings_bp, url_prefix="/api/readings")
    app.register_blueprint(billing_bp, url_prefix="/api/billing")
    app.register_blueprint(datasets_bp, url_prefix="/api/datasets")
    app.register_blueprint(ml_bp, url_prefix="/api/ml")
    app.register_blueprint(investigations_bp, url_prefix="/api/investigations")
    app.register_blueprint(complaints_bp, url_prefix="/api/complaints")
    app.register_blueprint(notifications_bp, url_prefix="/api/notifications")
    app.register_blueprint(reports_bp, url_prefix="/api/reports")
    app.register_blueprint(simulator_bp, url_prefix="/api/admin/simulator")
    app.register_blueprint(live_bp, url_prefix="/api")
    app.register_blueprint(apspdcl_bp, url_prefix="/api/apspdcl")

    @app.route("/api/health", methods=["GET"])
    def health():
        try:
            db.session.execute(text("SELECT 1"))
            db_status = "connected"
        except Exception as exc:
            app.logger.error("Health check database failure: %s", exc)
            return jsonify({
                "status": "unhealthy",
                "service": "SmartGrid AI Backend",
                "database": "disconnected",
            }), 503
        return jsonify({
            "status": "healthy",
            "service": "SmartGrid AI Backend",
            "version": "1.1.0",
            "database": db_status,
            "db_dialect": db.engine.dialect.name,
        }), 200

    @app.errorhandler(413)
    def file_too_large(_e):
        return jsonify({"error": "Uploaded file exceeds the 16 MB limit."}), 413

    @app.errorhandler(404)
    def not_found(_e):
        return jsonify({"error": "Requested resource was not found."}), 404

    @app.errorhandler(500)
    def internal_error(err):
        app.logger.exception("Unhandled server error: %s", err)
        return jsonify({"error": "An internal server error occurred."}), 500

    with app.app_context():
        db.create_all()
        _ensure_schema_upgrades()

    return app
