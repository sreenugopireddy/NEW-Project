import io
import json
import os
import sqlite3
import shutil
import sys
import ssl
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.models import Bill, Complaint, Consumer, DetectionResult, Investigation, MeterReading, Notification, Officer, User
from app.services.seed_service import seed_database
from app.ml.pipeline import FEATURE_COLUMNS
from app.utils.email_service import send_email
from app.utils.rate_limit import reset_rate_limits
from config import TestConfig


@pytest.fixture
def client(tmp_path):
    reset_rate_limits()
    project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    upload_dir = tmp_path / "datasets"
    evidence_dir = tmp_path / "evidence"
    models_dir = tmp_path / "models"
    isolated_config = type("IsolatedTestConfig", (TestConfig,), {
        "UPLOAD_FOLDER": str(upload_dir),
        "EVIDENCE_FOLDER": str(evidence_dir),
        "ML_MODELS_FOLDER": str(models_dir),
    })
    app = create_app(isolated_config)
    sample_dataset = os.path.join(project_root, "datasets", "synthetic_electricity_1200.csv")
    if os.path.isfile(sample_dataset):
        shutil.copy2(sample_dataset, upload_dir / "synthetic_electricity_1200.csv")
    source_models_dir = os.path.join(project_root, "ml_models")
    if os.path.isdir(source_models_dir):
        for filename in os.listdir(source_models_dir):
            source_path = os.path.join(source_models_dir, filename)
            if os.path.isfile(source_path):
                shutil.copy2(source_path, models_dir / filename)

    with app.app_context():
        db.create_all()
        seed_database()
        yield app.test_client()
        db.session.remove()
        db.drop_all()


def login_as(client, identifier, password, role):
    res = client.post(
        "/api/auth/login",
        json={"identifier": identifier, "password": password, "role": role},
    )
    assert res.status_code == 200
    return res.get_json()["access_token"]


def test_health_endpoint(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.get_json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"


def test_jwt_refresh_token_flow(client):
    login_res = client.post(
        "/api/auth/login",
        json={"identifier": "consumer@smartgrid.ai", "password": "Consumer@123", "role": "consumer"},
    )
    assert login_res.status_code == 200
    refresh_token = login_res.get_json().get("refresh_token")
    assert refresh_token

    refresh_res = client.post(
        "/api/auth/refresh",
        headers={"Authorization": f"Bearer {refresh_token}"},
    )
    assert refresh_res.status_code == 200
    assert refresh_res.get_json().get("access_token")


def test_email_status_is_admin_only_and_does_not_expose_credentials(client):
    assert client.get("/api/auth/email-status").status_code == 401

    consumer_token = login_as(client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    forbidden = client.get(
        "/api/auth/email-status",
        headers={"Authorization": f"Bearer {consumer_token}"},
    )
    assert forbidden.status_code == 403

    with client.application.app_context():
        client.application.config.update({
            "SMTP_HOST": "smtp.gmail.com",
            "SMTP_PORT": 587,
            "SMTP_USE_TLS": True,
            "SMTP_USERNAME": "configured@example.com",
            "SMTP_PASSWORD": "test-secret",
            "SMTP_FROM_EMAIL": "configured@example.com",
        })

    admin_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    status = client.get(
        "/api/auth/email-status",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert status.status_code == 200
    assert status.get_json() == {"configured": True, "missing": [], "issues": []}
    assert b"test-secret" not in status.data
    assert b"configured@example.com" not in status.data


def test_email_service_uses_starttls_and_reports_smtp_rejection(client):
    with client.application.app_context():
        client.application.config.update({
            "SMTP_HOST": "smtp.gmail.com",
            "SMTP_PORT": 587,
            "SMTP_USE_TLS": True,
            "SMTP_USERNAME": "configured@example.com",
            "SMTP_PASSWORD": "test-secret",
            "SMTP_FROM_EMAIL": "configured@example.com",
        })
        with patch("app.utils.email_service.smtplib.SMTP") as smtp_factory:
            server = smtp_factory.return_value.__enter__.return_value
            server.send_message.return_value = {}
            sent, error = send_email(
                "consumer@example.com",
                "Password reset",
                "<p>Use this link: https://example.com/reset-password?token=abc</p>",
                "Use this link: https://example.com/reset-password?token=abc",
            )

        assert sent is True
        assert error is None
        smtp_factory.assert_called_once_with("smtp.gmail.com", 587, timeout=15)
        server.starttls.assert_called_once()
        assert isinstance(server.starttls.call_args.kwargs["context"], ssl.SSLContext)
        server.login.assert_called_once_with("configured@example.com", "test-secret")
        message = server.send_message.call_args.args[0]
        assert message["From"] == "configured@example.com"
        assert message["To"] == "consumer@example.com"
        assert "https://example.com/reset-password?token=abc" in message.get_body(
            preferencelist=("plain",)
        ).get_content()

        with patch("app.utils.email_service.smtplib.SMTP") as smtp_factory:
            server = smtp_factory.return_value.__enter__.return_value
            server.send_message.return_value = {
                "consumer@example.com": (550, b"mailbox unavailable")
            }
            sent, error = send_email(
                "consumer@example.com",
                "Password reset",
                "<p>Reset</p>",
                "Reset",
            )

        assert sent is False
        assert error == "SMTP server rejected the recipient address."


def test_auth_roles_and_mismatch_blocked(client):
    res = client.post(
        "/api/auth/login",
        json={"identifier": "consumer@smartgrid.ai", "password": "Consumer@123", "role": "admin"},
    )
    assert res.status_code == 403

    c_token = login_as(client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    res2 = client.get("/api/consumers", headers={"Authorization": f"Bearer {c_token}"})
    assert res2.status_code == 403


def test_officer_data_is_limited_to_assigned_cases(client):
    officer_token = login_as(client, "officer@smartgrid.ai", "Officer@123", "officer")
    headers = {"Authorization": f"Bearer {officer_token}"}

    with client.application.app_context():
        officer_user = User.query.filter_by(email="officer@smartgrid.ai").first()
        officer = officer_user.officer_profile
        assigned_consumer = Consumer.query.first()
        assigned_reading = MeterReading.query.filter_by(
            consumer_db_id=assigned_consumer.id
        ).first()

        unassigned_consumer = Consumer(
            consumer_id="CON-SCOPE-UNASSIGNED",
            full_name="Unassigned Scope Test",
            email="scope-unassigned@example.test",
            phone="0000000000",
            address="Test address",
            meter_number="MTR-SCOPE-UNASSIGNED",
            connection_type="Residential",
            sanctioned_load=5,
            registration_date=date.today(),
        )
        db.session.add(unassigned_consumer)
        db.session.flush()
        unassigned_reading = MeterReading(
            consumer_db_id=unassigned_consumer.id,
            meter_number=unassigned_consumer.meter_number,
            previous_reading=100,
            current_reading=150,
            units_consumed=50,
            previous_month_units=40,
            reading_date=date(2090, 1, 1),
            billing_amount=385,
            source="test",
        )
        db.session.add(unassigned_reading)
        db.session.flush()

        assigned_detection = DetectionResult(
            consumer_db_id=assigned_consumer.id,
            reading_id=assigned_reading.id,
            model_used="Test",
            prediction="Suspicious",
            risk_level="High",
            anomaly_score=0.9,
            contributing_indicators="Assigned test case",
            dataset_source="Test",
        )
        unassigned_detection = DetectionResult(
            consumer_db_id=unassigned_consumer.id,
            reading_id=unassigned_reading.id,
            model_used="Test",
            prediction="Suspicious",
            risk_level="High",
            anomaly_score=0.9,
            contributing_indicators="Unassigned test case",
            dataset_source="Test",
        )
        db.session.add_all([assigned_detection, unassigned_detection])
        db.session.flush()
        assigned_case = Investigation(
            case_number="CASE-SCOPE-ASSIGNED",
            detection_id=assigned_detection.id,
            consumer_db_id=assigned_consumer.id,
            officer_db_id=officer.id,
            status="Assigned",
        )
        unassigned_case = Investigation(
            case_number="CASE-SCOPE-UNASSIGNED",
            detection_id=unassigned_detection.id,
            consumer_db_id=unassigned_consumer.id,
            officer_db_id=None,
            status="Pending",
        )
        db.session.add_all([assigned_case, unassigned_case])
        db.session.add(Bill(
            bill_number="BILL-SCOPE-UNASSIGNED",
            consumer_db_id=unassigned_consumer.id,
            reading_id=unassigned_reading.id,
            billing_month="2090-01",
            units_consumed=50,
            rate_per_unit=6.5,
            fixed_charge=60,
            tax_amount=19.25,
            total_amount=404.25,
            due_date=date(2090, 1, 16),
            payment_status="Unpaid",
        ))
        db.session.commit()

        assigned_consumer_id = assigned_consumer.id
        unassigned_consumer_id = unassigned_consumer.id
        assigned_reading_id = assigned_reading.id
        unassigned_reading_id = unassigned_reading.id
        assigned_detection_id = assigned_detection.id
        unassigned_detection_id = unassigned_detection.id
        expected_assigned_consumers = db.session.query(
            Investigation.consumer_db_id
        ).filter_by(officer_db_id=officer.id).distinct().count()

    consumers_res = client.get("/api/consumers", headers=headers)
    assert consumers_res.status_code == 200
    consumer_ids = {consumer["id"] for consumer in consumers_res.get_json()["consumers"]}
    assert assigned_consumer_id in consumer_ids
    assert unassigned_consumer_id not in consumer_ids
    assert client.get(
        f"/api/consumers/{unassigned_consumer_id}", headers=headers
    ).status_code == 403

    unassigned_readings_res = client.get(
        "/api/readings",
        query_string={"consumer_db_id": unassigned_consumer_id},
        headers=headers,
    )
    assert unassigned_readings_res.status_code == 200
    assert unassigned_readings_res.get_json()["readings"] == []
    assert client.get(
        f"/api/readings/{assigned_reading_id}", headers=headers
    ).status_code == 200
    assert client.get(
        f"/api/readings/{unassigned_reading_id}", headers=headers
    ).status_code == 403

    results_res = client.get("/api/ml/results", headers=headers)
    assert results_res.status_code == 200
    detection_ids = {result["id"] for result in results_res.get_json()["results"]}
    assert assigned_detection_id in detection_ids
    assert unassigned_detection_id not in detection_ids

    stats_res = client.get("/api/reports/dashboard-stats", headers=headers)
    assert stats_res.status_code == 200
    assert stats_res.get_json()["kpis"]["total_consumers"] == expected_assigned_consumers
    assert all(
        case["case_number"] != "CASE-SCOPE-UNASSIGNED"
        for case in stats_res.get_json()["pending_cases"]
    )

    for report_type, private_marker in (
        ("usage", "MTR-SCOPE-UNASSIGNED"),
        ("billing", "BILL-SCOPE-UNASSIGNED"),
        ("investigations", "CASE-SCOPE-UNASSIGNED"),
        ("suspicious", "CON-SCOPE-UNASSIGNED"),
    ):
        report_res = client.get(
            "/api/reports/export",
            query_string={"type": report_type, "format": "csv"},
            headers=headers,
        )
        assert report_res.status_code == 200
        assert private_marker not in report_res.get_data(as_text=True)


def test_dataset_upload_does_not_replace_existing_file(client):
    admin_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    headers = {"Authorization": f"Bearer {admin_token}"}
    existing_path = Path(client.application.config["UPLOAD_FOLDER"]) / "collision.csv"
    existing_path.write_text("preserve this dataset\n", encoding="utf-8")

    response = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"file": (io.BytesIO(b"units_consumed\n25\n"), "collision.csv")},
        content_type="multipart/form-data",
    )

    assert response.status_code == 409
    assert "already exists" in response.get_json()["error"]
    assert existing_path.read_text(encoding="utf-8") == "preserve this dataset\n"


def test_dataset_schema_validation_mapping_and_unlabelled_training(client):
    admin_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    headers = {"Authorization": f"Bearer {admin_token}"}
    missing_response = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={
            "file": (io.BytesIO(b"units_consumed,previous_month_units\n10,9\n"), "missing_features.csv"),
            "dataset_type": "custom",
        },
        content_type="multipart/form-data",
    )
    assert missing_response.status_code == 400
    assert "missing required model features" in missing_response.get_json()["error"]

    raw_columns = [f"source_{index}" for index in range(len(FEATURE_COLUMNS))]
    mapping = {
        source: target for source, target in zip(raw_columns, FEATURE_COLUMNS)
    }
    rows = [
        ",".join(str(row_index + column_index + 1) for column_index in range(len(raw_columns)))
        for row_index in range(20)
    ]
    csv_content = (",".join(raw_columns) + "\n" + "\n".join(rows + [rows[-1]]) + "\n").encode()
    valid_response = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={
            "file": (io.BytesIO(csv_content), "mapped_unlabelled.csv"),
            "dataset_type": "custom",
            "column_mapping": json.dumps(mapping),
        },
        content_type="multipart/form-data",
    )
    assert valid_response.status_code == 201
    validation = valid_response.get_json()["validation"]
    assert validation["dataset_provenance"] == "custom_unverified"
    assert validation["label_column"] is None
    assert validation["binary_labels_present"] is False
    assert validation["supervised_training_eligible"] is False
    assert validation["label_semantics_verified"] is False
    assert valid_response.get_json()["import_record"]["duplicates_removed"] == 1

    trained = client.post(
        "/api/ml/train",
        headers=headers,
        json={"dataset_filename": "mapped_unlabelled.csv"},
    )
    assert trained.status_code == 200
    metrics = trained.get_json()["metrics"]
    assert metrics["dataset_type"] == "custom"
    assert metrics["supervised_label_status"] == "unavailable"
    assert metrics["label_semantics_verified"] is False
    assert "random_forest" not in metrics


def test_email_verification_and_password_reset_flows(client):
    # Without SMTP configured, forgot-password for an existing user must NOT pretend email was sent
    fail_res = client.post("/api/auth/forgot-password", json={"email": "consumer@smartgrid.ai"})
    assert fail_res.status_code == 503

    # With mocked SMTP delivery, capture the real reset token & verification token
    sent_emails = []

    def fake_send_email(to_email, subject, html_body, text_body=""):
        sent_emails.append({
            "to": to_email,
            "subject": subject,
            "html": html_body,
            "text": text_body,
        })
        return True, None

    with patch("app.routes.auth.send_email", side_effect=fake_send_email):
        # 1. Register new consumer -> sends verification email
        reg = client.post(
            "/api/auth/register",
            json={
                "full_name": "Verify Test User",
                "email": "verifytest@example.com",
                "phone": "9998887771",
                "address": "10 Grid Lane",
                "connection_type": "Residential",
                "sanctioned_load": 5.0,
                "password": "Password123",
            },
        )
        assert reg.status_code == 201
        assert reg.get_json()["email_sent"] is True
        assert reg.get_json()["user"]["email_verified"] is False

        verify_token = sent_emails[-1]["text"].split("token=")[-1].strip()
        ver_res = client.post("/api/auth/verify-email", json={"token": verify_token})
        assert ver_res.status_code == 200

        # Single-use check: reusing verification token must fail
        ver_reuse = client.post("/api/auth/verify-email", json={"token": verify_token})
        assert ver_reuse.status_code == 400

        # 2. Forgot password -> sends reset link
        fp = client.post("/api/auth/forgot-password", json={"email": "verifytest@example.com"})
        assert fp.status_code == 200
        reset_email = sent_emails[-1]
        reset_link = reset_email["text"].rsplit(": ", 1)[-1]
        assert reset_link.startswith("http://localhost:5176/reset-password?token=")
        assert reset_email["html"].count("<a href=") == 1
        assert f"href='{reset_link}'" in reset_email["html"]
        reset_token = reset_link.split("token=", 1)[1]

        # Reset password
        rp = client.post(
            "/api/auth/reset-password",
            json={"token": reset_token, "new_password": "NewPassword456"},
        )
        assert rp.status_code == 200

        # Single-use check: reusing reset token must fail
        rp_reuse = client.post(
            "/api/auth/reset-password",
            json={"token": reset_token, "new_password": "AnotherPassword789"},
        )
        assert rp_reuse.status_code == 400

        # Login with new password succeeds
        tok = login_as(client, "verifytest@example.com", "NewPassword456", "consumer")

        # Change password while authenticated
        cp = client.post(
            "/api/auth/change-password",
            headers={"Authorization": f"Bearer {tok}"},
            json={"current_password": "NewPassword456", "new_password": "FinalPassword999"},
        )
        assert cp.status_code == 200


def test_consumer_portal_records_complaints_profile_and_notifications_are_scoped(client):
    registration = {
        "full_name": "Portal Test Consumer",
        "email": "portal-consumer@example.test",
        "phone": "+1 555 123 4567",
        "address": "12 Portal Road",
        "meter_number": "MTR-PORTAL-TEST",
        "password": "PortalPass123",
    }
    invalid_registration = client.post(
        "/api/auth/register",
        json={**registration, "email": "not-an-email"},
    )
    assert invalid_registration.status_code == 400
    invalid_load = client.post(
        "/api/auth/register",
        json={**registration, "email": "invalid-load@example.test", "sanctioned_load": -1},
    )
    assert invalid_load.status_code == 400
    with patch("app.routes.auth.send_email", return_value=(False, "SMTP unavailable")):
        registered = client.post("/api/auth/register", json=registration)
    assert registered.status_code == 201
    token = login_as(client, registration["email"], registration["password"], "consumer")
    headers = {"Authorization": f"Bearer {token}"}

    with client.application.app_context():
        own = Consumer.query.filter_by(email=registration["email"]).one()
        other = Consumer.query.filter(
            Consumer.email != registration["email"],
            Consumer.user_id.isnot(None),
        ).first()
        own_reading = MeterReading(
            consumer_db_id=own.id, meter_number=own.meter_number,
            previous_reading=10, current_reading=35, units_consumed=25,
            previous_month_units=25, reading_date=date.today() - timedelta(days=3),
            billing_amount=200,
        )
        other_reading = MeterReading(
            consumer_db_id=other.id, meter_number=other.meter_number,
            previous_reading=20, current_reading=80, units_consumed=60,
            previous_month_units=60, reading_date=date.today() - timedelta(days=4),
            billing_amount=400,
        )
        db.session.add_all([own_reading, other_reading])
        db.session.flush()
        own_bill = Bill(
            bill_number="BILL-PORTAL-OWN", consumer_db_id=own.id,
            reading_id=own_reading.id, billing_month="2026-11",
            units_consumed=25, rate_per_unit=5, fixed_charge=50,
            tax_amount=0, total_amount=175, due_date=date.today() + timedelta(days=10),
        )
        other_bill = Bill(
            bill_number="BILL-PORTAL-OTHER", consumer_db_id=other.id,
            reading_id=other_reading.id, billing_month="2026-11",
            units_consumed=60, rate_per_unit=5, fixed_charge=50,
            tax_amount=0, total_amount=350, due_date=date.today() + timedelta(days=10),
        )
        db.session.add_all([own_bill, other_bill])
        db.session.commit()
        own_reading_id, other_reading_id = own_reading.id, other_reading.id
        own_bill_id, other_bill_id = own_bill.id, other_bill.id
        other_user_id = other.user_id

    stats = client.get("/api/reports/dashboard-stats", headers=headers).get_json()
    assert stats["kpis"]["total_units"] == 25
    assert stats["kpis"]["total_billed"] == 175
    assert [r["id"] for r in client.get("/api/readings", headers=headers).get_json()["readings"]] == [own_reading_id]
    assert [b["id"] for b in client.get("/api/billing", headers=headers).get_json()["bills"]] == [own_bill_id]
    assert client.get(f"/api/readings/{other_reading_id}", headers=headers).status_code == 403
    assert client.get(f"/api/billing/{other_bill_id}/pdf", headers=headers).status_code == 403
    assert client.post(f"/api/billing/{other_bill_id}/pay", headers=headers).status_code == 403
    paid = client.post(f"/api/billing/{own_bill_id}/pay", headers=headers)
    assert paid.status_code == 200
    assert paid.get_json()["bill"]["payment_status"] == "Paid"
    with client.application.app_context():
        assert db.session.get(Bill, own_bill_id).payment_status == "Paid"

    bad_complaint = client.post(
        "/api/complaints", headers=headers,
        json={"category": "Invalid", "subject": "Help", "description": "Details"},
    )
    assert bad_complaint.status_code == 400
    submitted = client.post(
        "/api/complaints", headers=headers,
        json={"category": "Meter Accuracy", "subject": "Meter check", "description": "Please inspect my meter."},
    )
    assert submitted.status_code == 201
    complaint_id = submitted.get_json()["complaint"]["id"]
    admin_headers = {
        "Authorization": f"Bearer {login_as(client, 'admin@smartgrid.ai', 'Admin@123', 'admin')}"
    }
    updated = client.put(
        f"/api/complaints/{complaint_id}", headers=admin_headers,
        json={"status": "In Progress", "admin_response": "Inspection scheduled."},
    )
    assert updated.status_code == 200
    tracked = client.get("/api/complaints", headers=headers).get_json()["complaints"]
    assert tracked[0]["status"] == "In Progress"

    profile_update = client.put(
        "/api/auth/me", headers=headers,
        json={"full_name": "Updated Portal Name", "phone": "5559990000", "address": "New Portal Road"},
    )
    assert profile_update.status_code == 200
    assert profile_update.get_json()["profile"]["address"] == "New Portal Road"
    assert client.put("/api/auth/me", headers=headers, json={"full_name": " "}).status_code == 400

    with client.application.app_context():
        db.session.add_all([
            Notification(user_id=other_user_id, title="Other", message="Not yours"),
        ])
        db.session.commit()
    notifications = client.get("/api/notifications", headers=headers).get_json()["notifications"]
    assert notifications
    assert all(n["user_id"] != other_user_id for n in notifications)


def test_rate_limiting_on_login(client):
    for _ in range(15):
        client.post(
            "/api/auth/login",
            json={"identifier": "admin@smartgrid.ai", "password": "wrong", "role": "admin"},
        )
    blocked = client.post(
        "/api/auth/login",
        json={"identifier": "admin@smartgrid.ai", "password": "wrong", "role": "admin"},
    )
    assert blocked.status_code == 429


def test_consumer_crud_and_meter_reading_validation(client):
    a_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    headers = {"Authorization": f"Bearer {a_token}"}

    created = client.post(
        "/api/consumers",
        headers=headers,
        json={
            "full_name": "CRUD Test User",
            "email": "crud@example.com",
            "phone": "9112233445",
            "address": "22 Voltage Ave",
            "meter_number": "MTR-99881",
            "connection_type": "Commercial",
            "sanctioned_load": 15.0,
        },
    )
    assert created.status_code == 201
    cid = created.get_json()["consumer"]["id"]

    updated = client.put(f"/api/consumers/{cid}", headers=headers, json={"phone": "9000000001"})
    assert updated.status_code == 200

    # Invalid reading (current < previous)
    bad = client.post(
        "/api/readings",
        headers=headers,
        json={"consumer_db_id": cid, "previous_reading": 500, "current_reading": 400, "reading_date": "2026-11-15"},
    )
    assert bad.status_code == 400

    # Valid reading + duplicate check
    good = client.post(
        "/api/readings",
        headers=headers,
        json={"consumer_db_id": cid, "previous_reading": 1000, "current_reading": 1320, "reading_date": "2026-11-15"},
    )
    assert good.status_code == 201
    assert good.get_json()["reading"]["units_consumed"] == 320.0

    dup = client.post(
        "/api/readings",
        headers=headers,
        json={"consumer_db_id": cid, "previous_reading": 1320, "current_reading": 1500, "reading_date": "2026-11-15"},
    )
    assert dup.status_code == 409

    deleted = client.delete(f"/api/consumers/{cid}", headers=headers)
    assert deleted.status_code == 200


def test_meter_reading_crud_validation_billing_and_persistence(client):
    admin_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    consumer_res = client.post(
        "/api/consumers",
        headers=admin_headers,
        json={
            "full_name": "Reading CRUD Consumer",
            "email": "reading-crud@example.test",
            "phone": "9000000111",
            "address": "Meter Test Road",
            "meter_number": "MTR-READING-CRUD",
            "connection_type": "Residential",
            "sanctioned_load": 5,
        },
    )
    assert consumer_res.status_code == 201
    consumer = consumer_res.get_json()["consumer"]
    today = date.today()
    first_date = (today - timedelta(days=60)).isoformat()
    second_date = (today - timedelta(days=30)).isoformat()

    invalid_consumer = client.post(
        "/api/readings",
        headers=admin_headers,
        json={
            "consumer_db_id": "not-an-id",
            "previous_reading": 100,
            "current_reading": 200,
            "reading_date": first_date,
        },
    )
    assert invalid_consumer.status_code == 400
    invalid_meter = client.post(
        "/api/readings",
        headers=admin_headers,
        json={
            "consumer_db_id": consumer["id"],
            "meter_number": "MTR-WRONG",
            "previous_reading": 100,
            "current_reading": 200,
            "reading_date": first_date,
        },
    )
    assert invalid_meter.status_code == 400
    invalid_date = client.post(
        "/api/readings",
        headers=admin_headers,
        json={
            "consumer_db_id": consumer["id"],
            "previous_reading": 100,
            "current_reading": 200,
            "reading_date": "2026-2-01",
        },
    )
    assert invalid_date.status_code == 400
    future_date = client.post(
        "/api/readings",
        headers=admin_headers,
        json={
            "consumer_db_id": consumer["id"],
            "previous_reading": 100,
            "current_reading": 200,
            "reading_date": (today + timedelta(days=1)).isoformat(),
        },
    )
    assert future_date.status_code == 400
    inconsistent_units = client.post(
        "/api/readings",
        headers=admin_headers,
        json={
            "consumer_db_id": consumer["id"],
            "previous_reading": 100,
            "current_reading": 200,
            "units_consumed": 99,
            "reading_date": first_date,
        },
    )
    assert inconsistent_units.status_code == 400

    first_reading_res = client.post(
        "/api/readings",
        headers=admin_headers,
        json={
            "consumer_db_id": consumer["id"],
            "consumer_id": consumer["consumer_id"],
            "meter_number": consumer["meter_number"],
            "previous_reading": 100,
            "current_reading": 200,
            "reading_date": first_date,
        },
    )
    assert first_reading_res.status_code == 201
    first_reading = first_reading_res.get_json()["reading"]
    assert first_reading["units_consumed"] == 100
    assert first_reading["previous_month_units"] == 100
    assert first_reading["meter_number"] == consumer["meter_number"]
    first_id = first_reading["id"]

    duplicate = client.post(
        "/api/readings",
        headers=admin_headers,
        json={
            "consumer_db_id": consumer["id"],
            "previous_reading": 200,
            "current_reading": 225,
            "reading_date": first_date,
        },
    )
    assert duplicate.status_code == 409

    second_reading_res = client.post(
        "/api/readings",
        headers=admin_headers,
        json={
            "consumer_db_id": consumer["id"],
            "previous_reading": 200,
            "current_reading": 260,
            "reading_date": second_date,
        },
    )
    assert second_reading_res.status_code == 201
    second_id = second_reading_res.get_json()["reading"]["id"]
    assert second_reading_res.get_json()["reading"]["previous_month_units"] == 100

    assert client.get(f"/api/readings/{first_id}").status_code == 401
    reading_detail = client.get(
        f"/api/readings/{first_id}", headers=admin_headers
    )
    assert reading_detail.status_code == 200
    bill_id = None
    detection_id = None
    with client.application.app_context():
        bill = Bill.query.filter_by(reading_id=first_id).one()
        bill_id = bill.id
        detection = DetectionResult(
            consumer_db_id=consumer["id"],
            reading_id=first_id,
            model_used="Test",
            prediction="Normal",
            risk_level="Low",
            anomaly_score=0.1,
            contributing_indicators="CRUD test",
            dataset_source="Test",
        )
        db.session.add(detection)
        db.session.commit()
        detection_id = detection.id

    update_res = client.put(
        f"/api/readings/{first_id}",
        headers=admin_headers,
        json={
            "consumer_db_id": consumer["id"],
            "consumer_id": consumer["consumer_id"],
            "meter_number": consumer["meter_number"],
            "previous_reading": 100,
            "current_reading": 250,
            "units_consumed": 150,
            "reading_date": first_date,
            "meter_event_flag": 1,
        },
    )
    assert update_res.status_code == 200
    assert update_res.get_json()["reading"]["units_consumed"] == 150
    assert update_res.get_json()["reading"]["meter_event_flag"] == 1
    assert client.put(
        f"/api/readings/{first_id}",
        headers=admin_headers,
        json={
            "previous_reading": 100,
            "current_reading": 200,
            "reading_date": second_date,
        },
    ).status_code == 409
    assert client.put(
        f"/api/readings/{first_id}",
        headers=admin_headers,
        json={"meter_number": "MTR-WRONG"},
    ).status_code == 400

    with client.application.app_context():
        db.session.expire_all()
        persisted_first = db.session.get(MeterReading, first_id)
        persisted_second = db.session.get(MeterReading, second_id)
        persisted_bill = db.session.get(Bill, bill_id)
        assert persisted_first.units_consumed == 150
        assert persisted_second.previous_month_units == 150
        assert persisted_bill.units_consumed == 150
        assert persisted_bill.total_amount == persisted_first.billing_amount

        persisted_bill.payment_status = "Paid"
        db.session.commit()
    blocked_paid_edit = client.put(
        f"/api/readings/{first_id}",
        headers=admin_headers,
        json={"current_reading": 280},
    )
    assert blocked_paid_edit.status_code == 409

    consumer_token = login_as(
        client, "consumer@smartgrid.ai", "Consumer@123", "consumer"
    )
    consumer_headers = {"Authorization": f"Bearer {consumer_token}"}
    assert client.get(
        f"/api/readings/{first_id}", headers=consumer_headers
    ).status_code == 403
    assert client.post(
        "/api/readings",
        headers=consumer_headers,
        json={},
    ).status_code == 403
    assert client.put(
        f"/api/readings/{first_id}",
        headers=consumer_headers,
        json={"current_reading": 280},
    ).status_code == 403
    assert client.delete(
        f"/api/readings/{first_id}",
        headers=consumer_headers,
    ).status_code == 403
    deleted = client.delete(f"/api/readings/{first_id}", headers=admin_headers)
    assert deleted.status_code == 200
    assert client.get(
        f"/api/readings/{first_id}", headers=admin_headers
    ).status_code == 404

    with client.application.app_context():
        assert db.session.get(MeterReading, first_id) is None
        preserved_bill = db.session.get(Bill, bill_id)
        preserved_detection = db.session.get(DetectionResult, detection_id)
        remaining_reading = db.session.get(MeterReading, second_id)
        assert preserved_bill is not None and preserved_bill.reading_id is None
        assert preserved_bill.payment_status == "Paid"
        assert preserved_detection is not None and preserved_detection.reading_id is None
        assert remaining_reading.previous_month_units == remaining_reading.units_consumed


def test_meter_reading_commits_survive_file_backed_sqlite_reopen(tmp_path):
    database_path = tmp_path / "meter-readings.sqlite"
    file_config = type("FileDatabaseConfig", (TestConfig,), {
        "SQLALCHEMY_DATABASE_URI": f"sqlite:///{database_path.as_posix()}",
        "UPLOAD_FOLDER": str(tmp_path / "datasets"),
        "EVIDENCE_FOLDER": str(tmp_path / "evidence"),
        "ML_MODELS_FOLDER": str(tmp_path / "models"),
    })
    app = create_app(file_config)
    with app.app_context():
        admin = User(
            user_code="ADM-FILE-TEST",
            full_name="Reading Persistence Admin",
            email="reading-persistence-admin@example.test",
            role="admin",
            is_active=True,
            email_verified=True,
        )
        admin.set_password("TestPassword!123")
        consumer = Consumer(
            consumer_id="CON-FILE-TEST",
            full_name="Reading Persistence Consumer",
            email="reading-persistence-consumer@example.test",
            phone="9000000222",
            address="Persistent Meter Lane",
            meter_number="MTR-FILE-TEST",
            connection_type="Residential",
            sanctioned_load=5,
            registration_date=date.today(),
        )
        db.session.add_all([admin, consumer])
        db.session.commit()
        consumer_db_id = consumer.id

    client = app.test_client()
    token = login_as(
        client, "reading-persistence-admin@example.test", "TestPassword!123", "admin"
    )
    headers = {"Authorization": f"Bearer {token}"}
    payload = {
        "consumer_db_id": consumer_db_id,
        "consumer_id": "CON-FILE-TEST",
        "meter_number": "MTR-FILE-TEST",
        "previous_reading": 100,
        "current_reading": 140,
        "reading_date": (date.today() - timedelta(days=5)).isoformat(),
    }

    try:
        created = client.post("/api/readings", headers=headers, json=payload)
        assert created.status_code == 201
        reading_id = created.get_json()["reading"]["id"]
        connection = sqlite3.connect(f"file:{database_path.as_posix()}?mode=ro", uri=True)
        try:
            row = connection.execute(
                "SELECT units_consumed FROM meter_readings WHERE id = ?",
                (reading_id,),
            ).fetchone()
            bill = connection.execute(
                "SELECT units_consumed, reading_id FROM bills WHERE reading_id = ?",
                (reading_id,),
            ).fetchone()
        finally:
            connection.close()
        assert row == (40.0,)
        assert bill == (40.0, reading_id)

        updated = client.put(
            f"/api/readings/{reading_id}",
            headers=headers,
            json={"previous_reading": 100, "current_reading": 175},
        )
        assert updated.status_code == 200
        connection = sqlite3.connect(f"file:{database_path.as_posix()}?mode=ro", uri=True)
        try:
            persisted = connection.execute(
                """
                SELECT r.current_reading, r.units_consumed, r.billing_amount,
                       b.units_consumed, b.total_amount
                FROM meter_readings r JOIN bills b ON b.reading_id = r.id
                WHERE r.id = ?
                """,
                (reading_id,),
            ).fetchone()
        finally:
            connection.close()
        assert persisted[0:2] == (175.0, 75.0)
        assert persisted[2] == persisted[4]
        assert persisted[3] == 75.0

        deleted = client.delete(f"/api/readings/{reading_id}", headers=headers)
        assert deleted.status_code == 200
        connection = sqlite3.connect(f"file:{database_path.as_posix()}?mode=ro", uri=True)
        try:
            deleted_count = connection.execute(
                "SELECT COUNT(*) FROM meter_readings WHERE id = ?",
                (reading_id,),
            ).fetchone()[0]
            preserved_bill = connection.execute(
                "SELECT reading_id FROM bills WHERE bill_number LIKE '%MTR-FILE-TEST%' OR consumer_db_id = ?",
                (consumer_db_id,),
            ).fetchone()
        finally:
            connection.close()
        assert deleted_count == 0
        assert preserved_bill == (None,)
    finally:
        with app.app_context():
            db.session.remove()
            db.engine.dispose()


def test_csv_upload_ml_detection_reports_and_activity_logs(client):
    a_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    headers = {"Authorization": f"Bearer {a_token}"}

    csv_content = (
        "units_consumed,previous_month_units,consumption_pct_change,historical_avg_units,"
        "consumption_variability,billing_amount,sanctioned_load,reading_difference,meter_event_flag\n"
        "250,240,4.1,245,10,1700,5,250,0\n"
        "250,240,4.1,245,10,1700,5,250,0\n"
        ",300,-50,290,45,800,5,150,1\n"
    ).encode("utf-8")

    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"file": (io.BytesIO(csv_content), "test_upload.csv"), "dataset_type": "custom"},
        content_type="multipart/form-data",
    )
    assert up.status_code == 201
    assert up.get_json()["import_record"]["duplicates_removed"] == 1

    det = client.post("/api/ml/run-detection", headers=headers, json={"algorithm": "ensemble"})
    assert det.status_code == 200
    assert det.get_json()["summary"]["analyzed"] >= 10

    met = client.get("/api/ml/metrics", headers=headers)
    assert met.status_code == 200
    assert "random_forest" in met.get_json()["metrics"]

    pdf_res = client.get("/api/reports/export?type=suspicious&format=pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.mimetype == "application/pdf"

    logs_res = client.get("/api/reports/activity-logs?page=1&per_page=5", headers=headers)
    assert logs_res.status_code == 200
    assert len(logs_res.get_json()["logs"]) >= 1


def test_officer_investigation_evidence_and_consumer_complaints(client):
    assert client.get("/api/investigations").status_code == 401

    c_token = login_as(client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    c_headers = {"Authorization": f"Bearer {c_token}"}
    assert client.get("/api/investigations", headers=c_headers).status_code == 403

    o_token = login_as(client, "officer@smartgrid.ai", "Officer@123", "officer")
    o_headers = {"Authorization": f"Bearer {o_token}"}

    with client.application.app_context():
        officer = User.query.filter_by(email="officer@smartgrid.ai").first().officer_profile
        officer_id = officer.id
        other_officer = Officer.query.filter(Officer.id != officer.id).first()
        consumer = Consumer.query.first()
        reading = MeterReading.query.filter_by(consumer_db_id=consumer.id).first()
        unassigned_detection = DetectionResult(
            consumer_db_id=consumer.id,
            reading_id=reading.id,
            model_used="Test",
            prediction="Suspicious",
            risk_level="High",
            anomaly_score=0.9,
            contributing_indicators="Unassigned test case",
            dataset_source="Test",
        )
        db.session.add(unassigned_detection)
        db.session.flush()
        unassigned_case = Investigation(
            case_number="CASE-OFFICER-UNASSIGNED",
            detection_id=unassigned_detection.id,
            consumer_db_id=consumer.id,
            officer_db_id=other_officer.id,
            status="Pending",
        )
        db.session.add(unassigned_case)
        db.session.commit()
        unassigned_case_id = unassigned_case.id

    cases = client.get("/api/investigations", headers=o_headers).get_json()["investigations"]
    assert len(cases) >= 1
    assert all(case["officer_db_id"] == officer_id for case in cases)
    assert all(case["id"] != unassigned_case_id for case in cases)
    case_id = cases[0]["id"]

    case_details = client.get(f"/api/investigations/{case_id}", headers=o_headers)
    assert case_details.status_code == 200
    assert case_details.get_json()["investigation"]["consumer_id"]
    assert client.get(f"/api/investigations/{case_id}/history").status_code == 401
    assert client.get(
        f"/api/investigations/{case_id}/history", headers=c_headers
    ).status_code == 403
    assert client.get(
        f"/api/investigations/{unassigned_case_id}", headers=o_headers
    ).status_code == 403
    assert client.get(
        f"/api/investigations/{case_id}/history", headers=o_headers
    ).get_json()["history"] == []
    assert client.get(
        f"/api/investigations/{unassigned_case_id}/history", headers=o_headers
    ).status_code == 403

    invalid_status = client.put(
        f"/api/investigations/{case_id}/update",
        headers=o_headers,
        json={"status": "Unknown"},
    )
    assert invalid_status.status_code == 400
    invalid_report = client.put(
        f"/api/investigations/{case_id}/update",
        headers=o_headers,
        json={"status": "Closed", "inspection_report": ["not", "text"]},
    )
    assert invalid_report.status_code == 400

    upd = client.put(
        f"/api/investigations/{case_id}/update",
        headers=o_headers,
        json={
            "status": "Under Investigation",
            "notes": "Field team dispatched.",
            "inspection_report": "Meter seal intact; no physical tampering observed.",
        },
    )
    assert upd.status_code == 200
    assert upd.get_json()["investigation"]["inspection_report"] == "Meter seal intact; no physical tampering observed."
    update_history = client.get(
        f"/api/investigations/{case_id}/history", headers=o_headers
    ).get_json()["history"]
    assert update_history[-1]["event_type"] == "updated"
    assert update_history[-1]["notes"] == "Field team dispatched."
    assert client.put(
        f"/api/investigations/{unassigned_case_id}/update",
        headers=o_headers,
        json={"status": "Under Investigation"},
    ).status_code == 403

    with client.application.app_context():
        db.session.expire_all()
        persisted_case = db.session.get(Investigation, case_id)
        assert persisted_case.notes == "Field team dispatched."
        assert persisted_case.inspection_report == "Meter seal intact; no physical tampering observed."

    # Unsafe file extension blocked
    bad_ev = client.post(
        f"/api/investigations/{case_id}/evidence",
        headers=o_headers,
        data={"file": (io.BytesIO(b"binary"), "payload.exe")},
        content_type="multipart/form-data",
    )
    assert bad_ev.status_code == 400

    # Allowed evidence uploaded & downloaded
    good_ev = client.post(
        f"/api/investigations/{case_id}/evidence",
        headers=o_headers,
        data={"file": (io.BytesIO(b"Meter seal broken"), "inspection.txt")},
        content_type="multipart/form-data",
    )
    assert good_ev.status_code == 200
    duplicate_ev = client.post(
        f"/api/investigations/{case_id}/evidence",
        headers=o_headers,
        data={"file": (io.BytesIO(b"should not replace"), "inspection.txt")},
        content_type="multipart/form-data",
    )
    assert duplicate_ev.status_code == 409
    evidence_history = client.get(
        f"/api/investigations/{case_id}/history", headers=o_headers
    ).get_json()["history"]
    assert evidence_history[-1]["event_type"] == "evidence_uploaded"
    assert evidence_history[-1]["evidence_file"].endswith("inspection.txt")

    dl_ev = client.get(f"/api/investigations/{case_id}/evidence", headers=o_headers)
    assert dl_ev.status_code == 200
    assert dl_ev.get_data() == b"Meter seal broken"
    original_evidence_filename = evidence_history[-1]["evidence_file"]
    replacement_ev = client.post(
        f"/api/investigations/{case_id}/evidence",
        headers=o_headers,
        data={"file": (io.BytesIO(b"Follow-up evidence"), "followup.txt")},
        content_type="multipart/form-data",
    )
    assert replacement_ev.status_code == 200
    old_ev = client.get(
        f"/api/investigations/{case_id}/evidence",
        query_string={"filename": original_evidence_filename},
        headers=o_headers,
    )
    assert old_ev.status_code == 200
    assert old_ev.get_data() == b"Meter seal broken"
    assert client.get(
        f"/api/investigations/{case_id}/evidence",
        query_string={"filename": "other-case-secret.txt"},
        headers=o_headers,
    ).status_code == 404
    assert client.get(
        f"/api/investigations/{unassigned_case_id}/evidence", headers=o_headers
    ).status_code == 403
    assert client.post(
        f"/api/investigations/{unassigned_case_id}/evidence",
        headers=o_headers,
        data={"file": (io.BytesIO(b"unauthorized"), "unauthorized.txt")},
        content_type="multipart/form-data",
    ).status_code == 403

    closed = client.put(
        f"/api/investigations/{case_id}/update",
        headers=o_headers,
        json={"status": "Closed"},
    )
    assert closed.status_code == 200
    assert closed.get_json()["investigation"]["closed_at"]
    history = client.get(
        "/api/investigations",
        query_string={"status": "Closed"},
        headers=o_headers,
    )
    assert case_id in {case["id"] for case in history.get_json()["investigations"]}
    update_history = client.get(
        f"/api/investigations/{case_id}/history", headers=o_headers
    ).get_json()["history"]
    assert update_history[-1]["status"] == "Closed"
    reopened = client.put(
        f"/api/investigations/{case_id}/update",
        headers=o_headers,
        json={"status": "Under Investigation"},
    )
    assert reopened.status_code == 200
    assert reopened.get_json()["investigation"]["closed_at"] is None
    update_history = client.get(
        f"/api/investigations/{case_id}/history", headers=o_headers
    ).get_json()["history"]
    assert update_history[-1]["previous_status"] == "Closed"
    assert [entry["event_type"] for entry in update_history] == [
        "updated",
        "evidence_uploaded",
        "evidence_uploaded",
        "updated",
        "updated",
    ]
    assert [entry["id"] for entry in update_history] == sorted(
        entry["id"] for entry in update_history
    )

    admin_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    assigned = client.put(
        f"/api/investigations/{unassigned_case_id}/assign",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"officer_db_id": officer_id},
    )
    assert assigned.status_code == 200
    assignment_history = client.get(
        f"/api/investigations/{unassigned_case_id}/history", headers=o_headers
    ).get_json()["history"]
    assert assignment_history[-1]["event_type"] == "assigned"
    assert assignment_history[-1]["status"] == "Assigned"

    # Consumer complaint workflow
    cmp_res = client.post(
        "/api/complaints",
        headers=c_headers,
        json={
            "category": "Billing Discrepancy",
            "subject": "Verify October reading",
            "description": "Please check meter reading.",
        },
    )
    assert cmp_res.status_code == 201


def test_admin_portal_complete_workflow(client):
    a_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    o_token = login_as(client, "officer@smartgrid.ai", "Officer@123", "officer")
    a_headers = {"Authorization": f"Bearer {a_token}"}
    o_headers = {"Authorization": f"Bearer {o_token}"}

    # 1. Dashboard stats from real DB
    stats = client.get("/api/reports/dashboard-stats", headers=a_headers)
    assert stats.status_code == 200
    assert stats.get_json()["kpis"]["total_consumers"] >= 10

    # 2. Officer provisioning (admin-only)
    forbidden_off = client.get("/api/consumers/officers", headers=o_headers)
    assert forbidden_off.status_code == 403

    created_off = client.post(
        "/api/consumers/officers",
        headers=a_headers,
        json={
            "full_name": "Kiran Inspector",
            "email": "kiran.officer@smartgrid.ai",
            "phone": "9888777666",
            "zone": "West Grid Zone",
            "designation": "Vigilance Lead",
        },
    )
    assert created_off.status_code == 201
    new_off_id = created_off.get_json()["officer"]["id"]

    officers_list = client.get("/api/consumers/officers", headers=a_headers)
    assert officers_list.status_code == 200
    assert any(o["id"] == new_off_id for o in officers_list.get_json()["officers"])

    # 3. Billing list, PDF download, and simulated payment
    bills = client.get("/api/billing", headers=a_headers).get_json()["bills"]
    assert len(bills) >= 1
    unpaid = next((b for b in bills if b["payment_status"] != "Paid"), bills[0])
    paid_res = client.post(f"/api/billing/{unpaid['id']}/pay", headers=a_headers)
    assert paid_res.status_code == 200
    assert paid_res.get_json()["bill"]["payment_status"] == "Paid"

    pdf_bill = client.get(f"/api/billing/{unpaid['id']}/pdf", headers=a_headers)
    assert pdf_bill.status_code == 200
    assert pdf_bill.mimetype == "application/pdf"

    # 4. Admin complaint response
    complaints = client.get("/api/complaints", headers=a_headers).get_json()["complaints"]
    assert len(complaints) >= 1
    cmp_upd = client.put(
        f"/api/complaints/{complaints[0]['id']}",
        headers=a_headers,
        json={"status": "Resolved", "admin_response": "Meter verified and calibrated."},
    )
    assert cmp_upd.status_code == 200
    assert cmp_upd.get_json()["complaint"]["status"] == "Resolved"

    # 5. Activity logs (admin-only)
    forbidden_logs = client.get("/api/reports/activity-logs", headers=o_headers)
    assert forbidden_logs.status_code == 403
    logs = client.get("/api/reports/activity-logs?page=1&per_page=10", headers=a_headers)
    assert logs.status_code == 200
    assert logs.get_json()["pagination"]["total"] >= 1

