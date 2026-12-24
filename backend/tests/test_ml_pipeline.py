import numpy as np
import pandas as pd
import pytest

from app.ml.pipeline import (
    FEATURE_COLUMNS,
    map_dataset_columns,
    predict_consumer_records,
    preprocess_dataframe,
    train_models,
)


def build_feature_frame(labels=None, is_synthetic=None):
    row_count = 40
    data = {
        column: np.linspace(index + 1, (index + 1) * row_count, row_count)
        for index, column in enumerate(FEATURE_COLUMNS)
    }
    if labels is not None:
        data["label"] = labels
    if is_synthetic is not None:
        data["is_synthetic"] = is_synthetic
    return pd.DataFrame(data)


def test_unlabelled_retraining_ignores_stale_random_forest(tmp_path):
    models_dir = tmp_path / "models"
    datasets_dir = tmp_path / "datasets"
    datasets_dir.mkdir()
    labeled_path = datasets_dir / "labeled.csv"
    unlabeled_path = datasets_dir / "unlabeled.csv"

    build_feature_frame([0] * 20 + [1] * 20).to_csv(labeled_path, index=False)
    labeled_metrics = train_models(
        str(labeled_path),
        str(models_dir),
        "research_labels",
        label_semantics_verified=True,
    )
    assert "random_forest" in labeled_metrics
    assert labeled_metrics["is_synthetic_evaluation"] is False

    build_feature_frame().to_csv(unlabeled_path, index=False)
    unlabeled_metrics = train_models(str(unlabeled_path), str(models_dir), "research_unlabeled")

    assert unlabeled_metrics["supervised_label_status"] == "unavailable"
    assert unlabeled_metrics["is_synthetic_evaluation"] is False
    assert (models_dir / "random_forest.joblib").exists()
    predictions = predict_consumer_records(
        build_feature_frame().head(1).to_dict(orient="records"),
        str(models_dir),
        str(datasets_dir),
        algorithm="random_forest",
    )
    assert predictions[0]["model_used"] == "Isolation Forest (no usable supervised labels)"


def test_single_class_labels_use_isolation_forest(tmp_path):
    models_dir = tmp_path / "models"
    datasets_dir = tmp_path / "datasets"
    datasets_dir.mkdir()
    dataset_path = datasets_dir / "single_class.csv"
    build_feature_frame([0] * 40, [True] * 40).to_csv(dataset_path, index=False)

    metrics = train_models(str(dataset_path), str(models_dir), "single_class_research")
    predictions = predict_consumer_records(
        build_feature_frame().head(1).to_dict(orient="records"),
        str(models_dir),
        str(datasets_dir),
        algorithm="ensemble",
    )

    assert metrics["supervised_label_status"] == "unusable_labels"
    assert "random_forest" not in metrics
    assert predictions[0]["model_used"] == "Isolation Forest (no usable supervised labels)"
    assert metrics["is_synthetic_evaluation"] is True


def test_valid_dataset_schema_mapping_removes_duplicates_and_imputes_partial_missing():
    aliases = {
        "consumption": [100.0, 100.0, 120.0],
        "previous_consumption": [90.0, 90.0, 100.0],
        "consumption_change_pct": [11.1, 11.1, 20.0],
        "average_consumption": [95.0, 95.0, 100.0],
        "consumption_std": [5.0, 5.0, 10.0],
        "bill_amount": [700.0, 700.0, np.nan],
        "load": [5.0, 5.0, 5.0],
        "reading_diff": [10.0, 10.0, 20.0],
        "event_flag": [0, 0, 1],
    }
    mapped = map_dataset_columns(pd.DataFrame(aliases))
    cleaned, stats = preprocess_dataframe(pd.DataFrame(aliases))

    assert set(FEATURE_COLUMNS).issubset(mapped.columns)
    assert stats["initial_rows"] == 3
    assert stats["duplicates_removed"] == 1
    assert stats["missing_values_handled"] == 1
    assert cleaned["billing_amount"].notna().all()


def test_explicit_research_column_mapping_is_applied():
    raw = pd.DataFrame({
        f"source_{index}": [float(index + 1), float(index + 2)]
        for index, _column in enumerate(FEATURE_COLUMNS)
    })
    mapping = {
        f"source_{index}": column
        for index, column in enumerate(FEATURE_COLUMNS)
    }

    cleaned, _stats = preprocess_dataframe(raw, mapping)
    assert set(FEATURE_COLUMNS).issubset(cleaned.columns)


def test_missing_required_feature_and_all_missing_column_are_rejected():
    raw = build_feature_frame().drop(columns=["billing_amount"])
    with pytest.raises(ValueError, match="missing required model features: billing_amount"):
        preprocess_dataframe(raw)

    raw = build_feature_frame()
    raw["billing_amount"] = np.nan
    with pytest.raises(ValueError, match="no numeric values: billing_amount"):
        preprocess_dataframe(raw)


def test_unlabelled_research_dataset_is_not_given_synthetic_labels(tmp_path):
    models_dir = tmp_path / "models"
    datasets_dir = tmp_path / "datasets"
    datasets_dir.mkdir()
    dataset_path = datasets_dir / "unlabelled_research.csv"
    build_feature_frame().to_csv(dataset_path, index=False)

    metrics = train_models(
        str(dataset_path),
        str(models_dir),
        "unlabelled_research",
        dataset_type="sgcc",
    )

    assert metrics["dataset_type"] == "sgcc"
    assert metrics["is_synthetic_evaluation"] is False
    assert metrics["supervised_label_status"] == "unavailable"
    assert metrics["label_semantics_verified"] is False
    assert "random_forest" not in metrics


def test_binary_labels_require_explicit_semantics_verification(tmp_path):
    models_dir = tmp_path / "models"
    datasets_dir = tmp_path / "datasets"
    datasets_dir.mkdir()
    dataset_path = datasets_dir / "binary_labels.csv"
    build_feature_frame([0] * 20 + [1] * 20).to_csv(dataset_path, index=False)

    unverified = train_models(str(dataset_path), str(models_dir), "research")
    assert unverified["supervised_label_status"] == "unverified_labels"
    assert "random_forest" not in unverified

    verified = train_models(
        str(dataset_path),
        str(models_dir),
        "research",
        label_semantics_verified=True,
    )
    assert verified["supervised_label_status"] == "usable_binary_labels"
    assert verified["label_semantics_verified"] is True
    assert "random_forest" in verified
