import os
from flask import Flask, jsonify
from flask_cors import CORS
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

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({
            "status": "healthy",
            "service": "SmartGrid AI Backend",
            "version": "1.0.0",
        }), 200

    with app.app_context():
        db.create_all()

    return app
