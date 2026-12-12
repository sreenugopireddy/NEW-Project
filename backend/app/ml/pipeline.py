import os
import json
from datetime import datetime, timezone
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import RandomForestClassifier, IsolationForest
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    precision_score,
    recall_score,
    f1_score,
    accuracy_score,
    confusion_matrix,
)

FEATURE_COLUMNS = [
    "units_consumed",
    "previous_month_units",
    "consumption_pct_change",
    "historical_avg_units",
    "consumption_variability",
    "billing_amount",
    "sanctioned_load",
    "reading_difference",
    "meter_event_flag",
]

DATASET_SOURCES = [
    {
        "id": "synthetic_demo",
        "name": "SmartGrid Synthetic Consumer-Month Dataset (1,200 Records)",
        "type": "Synthetic Demonstration Data",
        "records": 1200,
        "has_verified_labels": False,
        "notes": (
            "Clearly labelled synthetic consumer-month dataset generated for software demonstration. "
            "Accuracy metrics on synthetic data do NOT represent real-world utility accuracy."
        ),
    },
    {
        "id": "sgcc_research",
        "name": "SGCC Electricity Theft Detection Dataset (Reference Schema)",
        "type": "Public Research Dataset (Supervised)",
        "reference_url": "https://github.com/henryRDlab/ElectricityTheftDetection",
        "has_verified_labels": True,
        "notes": (
            "State Grid Corporation of China (SGCC) daily smart meter consumption records with theft labels. "
            "Upload CSV via Dataset Management to train supervised experiments."
        ),
    },
    {
        "id": "london_smart_meter",
        "name": "London Smart Meter Consumption Dataset (Reference Schema)",
        "type": "Public Research Dataset (Unsupervised Analysis Only)",
        "reference_url": "https://zenodo.org/records/4656072",
        "has_verified_labels": False,
        "notes": (
            "Useful for consumption trend and anomaly analysis, but contains NO verified electricity theft labels. "
            "Results must be treated as experimental anomaly alerts only."
        ),
    },
]


def generate_synthetic_dataset(output_path: str, n_records: int = 1200, seed: int = 42) -> pd.DataFrame:
    """Generate >= 1,000 clearly labelled synthetic consumer-month records for demonstration."""
    rng = np.random.default_rng(seed)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    rows = []
    n_consumers = 100
    months_per_consumer = max(12, n_records // n_consumers)

    for c_idx in range(1, n_consumers + 1):
        cid = f"SYN-CON-{c_idx:04d}"
        conn_type = rng.choice(["Residential", "Commercial", "Industrial"], p=[0.65, 0.25, 0.10])
        if conn_type == "Residential":
            sanctioned_load = float(rng.choice([3.0, 5.0, 7.5]))
            base_units = rng.uniform(180, 420)
            rate = 6.5
        elif conn_type == "Commercial":
            sanctioned_load = float(rng.choice([10.0, 15.0, 25.0]))
            base_units = rng.uniform(600, 1600)
            rate = 9.25
        else:
            sanctioned_load = float(rng.choice([30.0, 50.0, 75.0]))
            base_units = rng.uniform(2200, 5500)
            rate = 11.0

        # Designate ~15% of consumers to exhibit synthetic anomalous/suspicious drops or tamper events
        is_anomalous_profile = (c_idx % 7 == 0)
        history = []

        for m in range(months_per_consumer):
            month_str = f"2025-{(m % 12) + 1:02d}-01"
            seasonal = 1.0 + 0.12 * np.sin((m % 12) * np.pi / 6.0)
            normal_units = base_units * seasonal * rng.uniform(0.90, 1.12)

            label = 0
            meter_event = 0
            if is_anomalous_profile and m >= 6 and rng.random() < 0.75:
                # Sudden abnormal drop (meter bypass simulation) or meter tamper flag
                units = round(normal_units * rng.uniform(0.15, 0.42), 2)
                meter_event = int(rng.choice([0, 1], p=[0.35, 0.65]))
                label = 1
            else:
                units = round(normal_units, 2)
                meter_event = int(rng.random() < 0.02)

            prev_units = history[-1] if history else round(normal_units * rng.uniform(0.95, 1.05), 2)
            history.append(units)
            hist_avg = float(np.mean(history))
            variability = float(np.std(history)) if len(history) > 1 else round(units * 0.08, 2)
            pct_change = ((units - prev_units) / max(prev_units, 1.0)) * 100.0
            billing_amt = round(units * rate + 75.0, 2)
            reading_diff = units

            rows.append({
                "consumer_id": cid,
                "connection_type": conn_type,
                "reading_date": month_str,
                "units_consumed": units,
                "previous_month_units": round(prev_units, 2),
                "consumption_pct_change": round(pct_change, 2),
                "historical_avg_units": round(hist_avg, 2),
                "consumption_variability": round(variability, 2),
                "billing_amount": billing_amt,
                "sanctioned_load": sanctioned_load,
                "reading_difference": reading_diff,
                "meter_event_flag": meter_event,
                "is_synthetic": True,
                "synthetic_anomaly_label": label,
            })

    df = pd.DataFrame(rows)
    df.to_csv(output_path, index=False)
    return df


def preprocess_dataframe(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Clean dataframe, remove duplicates, handle missing values, and validate numeric fields."""
    initial_rows = len(df)
    df = df.copy()
    df = df.drop_duplicates()
    duplicates_removed = initial_rows - len(df)

    missing_count = int(df[FEATURE_COLUMNS].isna().sum().sum()) if all(c in df.columns for c in FEATURE_COLUMNS) else 0

    for col in FEATURE_COLUMNS:
        if col not in df.columns:
            df[col] = 0.0
        df[col] = pd.to_numeric(df[col], errors="coerce")

    missing_count = max(missing_count, int(df[FEATURE_COLUMNS].isna().sum().sum()))
    df[FEATURE_COLUMNS] = df[FEATURE_COLUMNS].fillna(df[FEATURE_COLUMNS].median(numeric_only=True)).fillna(0.0)

    # Ensure non-negative units
    df["units_consumed"] = df["units_consumed"].clip(lower=0.0)
    df["previous_month_units"] = df["previous_month_units"].clip(lower=0.0)

    stats = {
        "initial_rows": initial_rows,
        "cleaned_rows": len(df),
        "duplicates_removed": duplicates_removed,
        "missing_values_handled": missing_count,
    }
    return df, stats


def train_models(dataset_path: str, models_dir: str, dataset_name: str = "synthetic_demo") -> dict:
    """Train Random Forest and Isolation Forest pipelines and save with Joblib."""
    os.makedirs(models_dir, exist_ok=True)
    if not os.path.exists(dataset_path):
        generate_synthetic_dataset(dataset_path)

    raw_df = pd.read_csv(dataset_path)
    df, prep_stats = preprocess_dataframe(raw_df)

    X = df[FEATURE_COLUMNS]
    has_labels = "synthetic_anomaly_label" in df.columns or "label" in df.columns
    label_col = "synthetic_anomaly_label" if "synthetic_anomaly_label" in df.columns else ("label" if "label" in df.columns else None)

    metrics = {
        "dataset_name": dataset_name,
        "dataset_rows": len(df),
        "preprocessing": prep_stats,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "is_synthetic_evaluation": bool(df.get("is_synthetic", pd.Series([True])).all()) if "is_synthetic" in df.columns else True,
        "disclaimer": (
            "Evaluation metrics are computed on demonstration/synthetic data and do not represent "
            "real-world utility theft detection accuracy. Suspicious alerts require field inspection."
        ),
    }

    # 1. Isolation Forest (unsupervised anomaly detector)
    iso_pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
        ("model", IsolationForest(n_estimators=150, contamination=0.12, random_state=42)),
    ])
    iso_pipeline.fit(X)
    joblib.dump(iso_pipeline, os.path.join(models_dir, "isolation_forest.joblib"))

    # 2. Random Forest Classifier (supervised when labels exist)
    if has_labels and label_col:
        y = df[label_col].astype(int)
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.25, random_state=42, stratify=y if y.nunique() > 1 else None
        )
        rf_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("model", RandomForestClassifier(
                n_estimators=150,
                max_depth=10,
                class_weight="balanced",
                random_state=42,
            )),
        ])
        rf_pipeline.fit(X_train, y_train)
        y_pred = rf_pipeline.predict(X_test)
        cm = confusion_matrix(y_test, y_pred, labels=[0, 1]).tolist()

        metrics["random_forest"] = {
            "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
            "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
            "f1_score": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
            "confusion_matrix": cm,
            "train_size": len(X_train),
            "test_size": len(X_test),
            "class_distribution": y.value_counts().to_dict(),
        }
        joblib.dump(rf_pipeline, os.path.join(models_dir, "random_forest.joblib"))

        # Isolation Forest comparison on test set
        iso_preds = np.where(iso_pipeline.predict(X_test) == -1, 1, 0)
        metrics["isolation_forest"] = {
            "precision": round(float(precision_score(y_test, iso_preds, zero_division=0)), 4),
            "recall": round(float(recall_score(y_test, iso_preds, zero_division=0)), 4),
            "f1_score": round(float(f1_score(y_test, iso_preds, zero_division=0)), 4),
            "confusion_matrix": confusion_matrix(y_test, iso_preds, labels=[0, 1]).tolist(),
        }
    else:
        iso_preds = np.where(iso_pipeline.predict(X) == -1, 1, 0)
        metrics["isolation_forest"] = {
            "anomalies_flagged": int(iso_preds.sum()),
            "normal_count": int((iso_preds == 0).sum()),
            "note": "No verified labels in dataset; unsupervised experimental anomaly alerts only.",
        }

    with open(os.path.join(models_dir, "model_metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    return metrics


def load_or_train_models(models_dir: str, datasets_dir: str) -> dict:
    rf_path = os.path.join(models_dir, "random_forest.joblib")
    iso_path = os.path.join(models_dir, "isolation_forest.joblib")
    metrics_path = os.path.join(models_dir, "model_metrics.json")
    synth_path = os.path.join(datasets_dir, "synthetic_electricity_1200.csv")

    if not (os.path.exists(rf_path) and os.path.exists(iso_path) and os.path.exists(metrics_path)):
        return train_models(synth_path, models_dir, "synthetic_demo")

    with open(metrics_path, "r", encoding="utf-8") as f:
        return json.load(f)


def predict_consumer_records(features_list: list[dict], models_dir: str, datasets_dir: str, algorithm: str = "ensemble") -> list[dict]:
    """Run trained ML models on consumer feature dictionaries and return structured predictions."""
    load_or_train_models(models_dir, datasets_dir)
    rf_path = os.path.join(models_dir, "random_forest.joblib")
    iso_path = os.path.join(models_dir, "isolation_forest.joblib")

    rf_model = joblib.load(rf_path) if os.path.exists(rf_path) else None
    iso_model = joblib.load(iso_path)

    df = pd.DataFrame(features_list)
    for col in FEATURE_COLUMNS:
        if col not in df.columns:
            df[col] = 0.0
    X = df[FEATURE_COLUMNS].fillna(0.0)

    # Isolation forest raw decision_function (lower = more anomalous)
    iso_scores = -iso_model.decision_function(X)
    # Normalize iso score roughly into [0, 1]
    iso_norm = np.clip((iso_scores + 0.15) / 0.45, 0.0, 1.0)
    iso_flags = iso_model.predict(X) == -1

    if rf_model is not None:
        rf_probs = rf_model.predict_proba(X)[:, 1]
    else:
        rf_probs = iso_norm

    results = []
    for idx, row in df.iterrows():
        rf_p = float(rf_probs[idx])
        iso_s = float(iso_norm[idx])
        iso_flag = bool(iso_flags[idx])

        if algorithm == "random_forest" and rf_model is not None:
            score = rf_p
            is_suspicious = rf_p >= 0.5
            model_used = "Random Forest"
        elif algorithm == "isolation_forest":
            score = iso_s
            is_suspicious = iso_flag or iso_s >= 0.6
            model_used = "Isolation Forest"
        else:
            score = round(0.6 * rf_p + 0.4 * iso_s, 4)
            is_suspicious = (score >= 0.52) or (rf_p >= 0.55 and iso_flag)
            model_used = "Ensemble (RF + Isolation Forest)"

        # Identify contributing indicators transparently
        indicators = []
        pct = float(row.get("consumption_pct_change", 0))
        if pct <= -35:
            indicators.append(f"Sharp consumption drop ({pct:.1f}% vs previous month)")
        elif pct >= 70:
            indicators.append(f"Unusual consumption spike (+{pct:.1f}% vs previous month)")
        if float(row.get("meter_event_flag", 0)) >= 1:
            indicators.append("Meter tamper / outage event indicator flagged")
        hist_avg = float(row.get("historical_avg_units", 0))
        units = float(row.get("units_consumed", 0))
        if hist_avg > 0 and units < 0.5 * hist_avg:
            indicators.append(f"Usage ({units:.1f} kWh) is <50% of historical avg ({hist_avg:.1f} kWh)")
        if float(row.get("sanctioned_load", 0)) > 0 and units > float(row.get("sanctioned_load", 1)) * 720 * 0.9:
            indicators.append("Usage approaches/exceeds sanctioned load capacity")
        if not indicators:
            indicators.append("Within expected consumption variance" if not is_suspicious else "Multi-feature statistical anomaly")

        if score >= 0.78:
            risk = "Critical"
        elif score >= 0.58:
            risk = "High"
        elif score >= 0.38:
            risk = "Medium"
        else:
            risk = "Low"

        results.append({
            "model_used": model_used,
            "prediction": "Suspicious" if is_suspicious else "Normal",
            "risk_level": risk,
            "anomaly_score": round(score, 4),
            "contributing_indicators": indicators,
        })
    return results
