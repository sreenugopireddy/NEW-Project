import json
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
    filename = secure_filename(file.filename)
    if not filename:
        return jsonify({"error": "The CSV filename is invalid."}), 400

    save_dir = current_app.config["UPLOAD_FOLDER"]
    os.makedirs(save_dir, exist_ok=True)
    save_path = os.path.join(save_dir, filename)
    if os.path.exists(save_path) or DatasetImport.query.filter_by(filename=filename).first():
        return jsonify({
            "error": f"A dataset named '{filename}' already exists. Choose a different filename to preserve the existing dataset."
        }), 409

    dataset_type = (request.form.get("dataset_type") or "custom").strip()
    source_notes = (request.form.get("source_notes") or "").strip()
    column_mapping_raw = request.form.get("column_mapping")

    try:
        df = pd.read_csv(file.stream)
    except Exception as exc:
        return jsonify({"error": f"Failed to parse CSV: {str(exc)}"}), 400

    column_mapping = None
    if column_mapping_raw:
        try:
            column_mapping = json.loads(column_mapping_raw)
            if not isinstance(column_mapping, dict):
                raise ValueError("column_mapping must be a JSON object.")
        except (json.JSONDecodeError, ValueError) as exc:
            return jsonify({"error": f"Invalid column_mapping: {exc}"}), 400

    try:
        cleaned_df, prep_stats = preprocess_dataframe(df, column_mapping)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    label_col = (
        "synthetic_anomaly_label" if "synthetic_anomaly_label" in cleaned_df.columns
        else "label" if "label" in cleaned_df.columns
        else None
    )
    label_distribution = {}
    usable_binary_labels = False
    if label_col:
        labels = pd.to_numeric(cleaned_df[label_col], errors="coerce")
        label_distribution = {
            str(label): int(count)
            for label, count in labels.value_counts(dropna=False).items()
        }
        usable_binary_labels = bool(labels.notna().all() and set(labels.unique()) == {0, 1})
    synthetic_marker = (
        "is_synthetic" in cleaned_df.columns
        and cleaned_df["is_synthetic"].fillna(False).astype(str).str.strip().str.lower()
        .isin({"true", "1", "yes"}).all()
    )
    provenance = (
        "synthetic_demo" if dataset_type == "synthetic" or synthetic_marker
        else "research_unverified" if dataset_type in {"sgcc", "london"}
        else "custom_unverified"
    )

    try:
        with open(save_path, "x", encoding="utf-8", newline="") as output_file:
            cleaned_df.to_csv(output_file, index=False)
    except FileExistsError:
        return jsonify({
            "error": f"A dataset named '{filename}' already exists. Choose a different filename to preserve the existing dataset."
        }), 409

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
        "validation": {
            "rows": len(cleaned_df),
            "duplicates_removed": prep_stats["duplicates_removed"],
            "missing_values_handled": prep_stats["missing_values_handled"],
            "dataset_provenance": provenance,
            "label_column": label_col,
            "binary_labels_present": usable_binary_labels,
            "supervised_training_eligible": bool(
                usable_binary_labels
                and label_col == "synthetic_anomaly_label"
                and provenance == "synthetic_demo"
            ),
            "label_distribution": label_distribution,
            "label_semantics_verified": False,
        },
        "preview": preview,
    }), 201
