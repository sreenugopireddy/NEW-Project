import io
import os
import pandas as pd
from flask import Blueprint, request, jsonify, current_app, send_file
from werkzeug.utils import secure_filename
from app.extensions import db
from app.models import DatasetImport
from app.utils.auth_utils import role_required, get_current_user
from app.utils.audit import log_activity
from app.ml.pipeline import DATASET_SOURCES, preprocess_dataframe, FEATURE_COLUMNS, generate_synthetic_dataset

datasets_bp = Blueprint("datasets", __name__)


@datasets_bp.route("", methods=["GET"])
@role_required("admin")
def list_datasets():
    imports = DatasetImport.query.order_by(DatasetImport.created_at.desc()).all()
    return jsonify({
        "imports": [i.to_dict() for i in imports],
        "reference_sources": DATASET_SOURCES,
    }), 200


@datasets_bp.route("/sample-csv", methods=["GET"])
@role_required("admin")
def download_sample_csv():
    datasets_dir = current_app.config["UPLOAD_FOLDER"]
    sample_path = os.path.join(datasets_dir, "synthetic_electricity_1200.csv")
    if not os.path.exists(sample_path):
        generate_synthetic_dataset(sample_path)
    return send_file(sample_path, mimetype="text/csv", as_attachment=True, download_name="sample_electricity_dataset.csv")


@datasets_bp.route("/upload", methods=["POST"])
@role_required("admin")
def upload_dataset():
    current_user = get_current_user()
    if "file" not in request.files:
        return jsonify({"error": "No CSV file provided."}), 400

    file = request.files["file"]
    if not file.filename or not file.filename.lower().endswith(".csv"):
        return jsonify({"error": "Only .csv files are supported."}), 400

    dataset_type = (request.form.get("dataset_type") or "custom").strip()
    source_notes = (request.form.get("source_notes") or "").strip()
    column_mapping_raw = request.form.get("column_mapping")

    try:
        df = pd.read_csv(file.stream)
    except Exception as exc:
        return jsonify({"error": f"Failed to parse CSV: {str(exc)}"}), 400

    if column_mapping_raw:
        import json
        try:
            mapping = json.loads(column_mapping_raw)
            df = df.rename(columns=mapping)
        except Exception:
            pass

    cleaned_df, prep_stats = preprocess_dataframe(df)

    filename = secure_filename(file.filename)
    save_dir = current_app.config["UPLOAD_FOLDER"]
    os.makedirs(save_dir, exist_ok=True)
    save_path = os.path.join(save_dir, filename)
    cleaned_df.to_csv(save_path, index=False)

    record = DatasetImport(
        filename=filename,
        dataset_type=dataset_type,
        total_rows=prep_stats["initial_rows"],
        valid_rows=prep_stats["cleaned_rows"],
        duplicates_removed=prep_stats["duplicates_removed"],
        missing_values_handled=prep_stats["missing_values_handled"],
        error_count=0,
        source_notes=source_notes or f"Uploaded {dataset_type} dataset",
        uploaded_by=current_user.id,
    )
    db.session.add(record)
    log_activity(current_user, "Uploaded Dataset CSV", f"{filename} ({prep_stats['cleaned_rows']} valid rows)")
    db.session.commit()

    preview = cleaned_df.head(10).fillna("").to_dict(orient="records")
    return jsonify({
        "message": "Dataset uploaded, validated, and cleaned successfully.",
        "import_record": record.to_dict(),
        "columns": list(cleaned_df.columns),
        "expected_features": FEATURE_COLUMNS,
        "preview": preview,
    }), 201
