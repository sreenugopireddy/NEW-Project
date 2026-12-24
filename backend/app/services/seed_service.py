import json
import os
from datetime import date
import numpy as np
from flask import current_app
from app.extensions import db
from app.models import (
    User,
    Consumer,
    Officer,
    MeterReading,
    DetectionResult,
    Investigation,
    Complaint,
    DatasetImport,
)
from app.services.billing_service import calculate_bill_amount, generate_bill_for_reading
from app.ml.pipeline import generate_synthetic_dataset, train_models, predict_consumer_records
from app.utils.audit import create_notification, log_activity


def seed_database():
    """Populate initial demo accounts, consumers, readings, bills, ML models, and cases if empty."""
    datasets_dir = current_app.config["UPLOAD_FOLDER"]
    models_dir = current_app.config["ML_MODELS_FOLDER"]
    synth_csv = os.path.join(datasets_dir, "synthetic_electricity_1200.csv")

    if not os.path.exists(synth_csv):
        generate_synthetic_dataset(synth_csv, n_records=1200, seed=42)

    if not os.path.exists(os.path.join(models_dir, "random_forest.joblib")):
        train_models(synth_csv, models_dir, "synthetic_electricity_1200.csv")

    if User.query.first() is not None:
        return  # Already seeded

    # 1. Admin User
    admin = User(
        user_code="ADM-001",
        full_name="System Administrator",
        email="admin@smartgrid.ai",
        role="admin",
        is_active=True,
        email_verified=True,
    )
    admin.set_password("Admin@123")
    db.session.add(admin)

    # 2. Officers
    officers_data = [
        ("OFF-101", "Arjun Mehta", "officer@smartgrid.ai", "+91-9876543210", "North Grid Zone", "Senior Vigilance Officer"),
        ("OFF-102", "Priya Nair", "priya.officer@smartgrid.ai", "+91-9876543211", "South Grid Zone", "Field Inspection Officer"),
    ]
    officer_objs = []
    for code, name, email, phone, zone, desig in officers_data:
        u = User(user_code=code, full_name=name, email=email, role="officer", is_active=True, email_verified=True)
        u.set_password("Officer@123")
        db.session.add(u)
        db.session.flush()
        off = Officer(officer_id=code, user_id=u.id, full_name=name, email=email, phone=phone, zone=zone, designation=desig)
        db.session.add(off)
        officer_objs.append(off)

    # 3. Demo Consumers (20 consumers, first one has known login consumer@smartgrid.ai)
    sample_consumers = [
        ("CON-1001", "Rohan Sharma", "consumer@smartgrid.ai", "+91-9123456701", "12 MG Road, Sector 4", "MTR-01001", "Residential", 5.0, False),
        ("CON-1002", "Ananya Iyer", "ananya@smartgrid.ai", "+91-9123456702", "45 Park Street, Block B", "MTR-01002", "Residential", 5.0, True),
        ("CON-1003", "Vikram Enterprises", "vikram@smartgrid.ai", "+91-9123456703", "88 Industrial Estate", "MTR-01003", "Industrial", 45.0, False),
        ("CON-1004", "GreenLeaf Mart", "greenleaf@smartgrid.ai", "+91-9123456704", "19 Commercial Complex", "MTR-01004", "Commercial", 15.0, True),
        ("CON-1005", "Meera Deshmukh", "meera@smartgrid.ai", "+91-9123456705", "7 Lakeview Residency", "MTR-01005", "Residential", 3.0, False),
        ("CON-1006", "Karan Malhotra", "karan@smartgrid.ai", "+91-9123456706", "22 Cedar Avenue", "MTR-01006", "Residential", 7.5, False),
        ("CON-1007", "Apex Textiles Ltd", "apex@smartgrid.ai", "+91-9123456707", "104 MIDC Phase 2", "MTR-01007", "Industrial", 60.0, True),
        ("CON-1008", "Sunita Rao", "sunita@smartgrid.ai", "+91-9123456708", "33 Rose Garden", "MTR-01008", "Residential", 5.0, False),
        ("CON-1009", "Metro Cafe & Bakery", "metro@smartgrid.ai", "+91-9123456709", "51 High Street", "MTR-01009", "Commercial", 12.0, False),
        ("CON-1010", "Deepak Joshi", "deepak@smartgrid.ai", "+91-9123456710", "14 Shanti Nagar", "MTR-01010", "Residential", 5.0, False),
    ]

    rng = np.random.default_rng(101)
    consumer_objs = []
    latest_readings_for_ml = []

    for cid, name, email, phone, addr, meter, ctype, load, is_anom in sample_consumers:
        u = User(user_code=cid, full_name=name, email=email, role="consumer", is_active=True, email_verified=True)
        u.set_password("Consumer@123")
        db.session.add(u)
        db.session.flush()

        c = Consumer(
            consumer_id=cid,
            user_id=u.id,
            full_name=name,
            email=email,
            phone=phone,
            address=addr,
            meter_number=meter,
            connection_type=ctype,
            sanctioned_load=load,
            registration_date=date(2025, 1, 15),
            status="Active",
        )
        db.session.add(c)
        db.session.flush()
        consumer_objs.append(c)

        base_units = 280.0 if ctype == "Residential" else (950.0 if ctype == "Commercial" else 3400.0)
        cum_reading = 10000.0
        prev_u = base_units
        history = []

        for m_offset in range(6):
            r_date = date(2026, 1 + m_offset, 28) if (1 + m_offset) <= 12 else date(2026, 6, 28)
            r_date = date(2026, 5 + m_offset, 25)
            if is_anom and m_offset >= 4:
                units = round(base_units * 0.22, 2)
                event_flag = 1
            else:
                units = round(base_units * rng.uniform(0.92, 1.09), 2)
                event_flag = 0

            prev_r = round(cum_reading, 2)
            curr_r = round(cum_reading + units, 2)
            cum_reading = curr_r
            calc = calculate_bill_amount(units, ctype)

            reading = MeterReading(
                consumer_db_id=c.id,
                meter_number=meter,
                previous_reading=prev_r,
                current_reading=curr_r,
                units_consumed=units,
                previous_month_units=prev_u,
                reading_date=r_date,
                billing_amount=calc["total_amount"],
                meter_event_flag=event_flag,
                source="seed",
            )
            db.session.add(reading)
            db.session.flush()
            bill = generate_bill_for_reading(c, reading)
            if m_offset < 5:
                bill.payment_status = "Paid"
            history.append(units)
            prev_u = units

        hist_avg = float(np.mean(history))
        var = float(np.std(history))
        pct_change = ((history[-1] - history[-2]) / max(history[-2], 1.0)) * 100.0
        latest_readings_for_ml.append((
            c,
            reading,
            {
                "units_consumed": history[-1],
                "previous_month_units": history[-2],
                "consumption_pct_change": round(pct_change, 2),
                "historical_avg_units": round(hist_avg, 2),
                "consumption_variability": round(var, 2),
                "billing_amount": reading.billing_amount,
                "sanctioned_load": c.sanctioned_load,
                "reading_difference": history[-1],
                "meter_event_flag": reading.meter_event_flag,
            },
        ))

    # 4. Run initial ML detection on seeded consumers
    preds = predict_consumer_records([item[2] for item in latest_readings_for_ml], models_dir, datasets_dir)
    for idx, ((c, reading, _), pred) in enumerate(zip(latest_readings_for_ml, preds)):
        det = DetectionResult(
            consumer_db_id=c.id,
            reading_id=reading.id,
            model_used=pred["model_used"],
            prediction=pred["prediction"],
            risk_level=pred["risk_level"],
            anomaly_score=pred["anomaly_score"],
            confidence_note="Experimental anomaly alert — requires field inspection.",
            contributing_indicators=json.dumps(pred["contributing_indicators"]),
            dataset_source="Seeded Demonstration Readings",
            is_experimental_alert=True,
        )
        db.session.add(det)
        db.session.flush()
        if pred["prediction"] == "Suspicious":
            assigned_off = officer_objs[idx % len(officer_objs)]
            inv = Investigation(
                case_number=f"CASE-{det.id:05d}",
                detection_id=det.id,
                consumer_db_id=c.id,
                officer_db_id=assigned_off.id,
                status="Assigned",
                priority="High" if pred["risk_level"] in ("High", "Critical") else "Medium",
                notes="Initial suspicious consumption drop detected by Ensemble model.",
            )
            db.session.add(inv)
            create_notification(
                assigned_off.user_id,
                "Assigned Suspicious Case",
                f"Case CASE-{det.id:05d} ({c.consumer_id}) assigned for field verification.",
                "Assignment",
            )

    # 5. Seed DatasetImport record & sample Complaint
    db.session.add(DatasetImport(
        filename="synthetic_electricity_1200.csv",
        dataset_type="synthetic",
        total_rows=1200,
        valid_rows=1200,
        duplicates_removed=0,
        missing_values_handled=0,
        source_notes="Initial 1,200 synthetic consumer-month records generated for demonstration.",
        uploaded_by=admin.id,
    ))
    db.session.add(Complaint(
        ticket_number="CMP-5001",
        consumer_db_id=consumer_objs[0].id,
        category="Meter Accuracy",
        subject="Requesting meter calibration check",
        description="My latest monthly unit reading looks slightly higher than usual; please verify.",
        status="Open",
    ))

    create_notification(admin.id, "SmartGrid AI Ready", "System initialized with demonstration dataset and trained ML models.", "System")
    log_activity(admin, "System Initialized", "Seeded database and trained Random Forest & Isolation Forest models")
    db.session.commit()
