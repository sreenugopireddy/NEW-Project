import io
import os
import sys
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.services.seed_service import seed_database
from config import TestConfig


@pytest.fixture
def client():
    app = create_app(TestConfig)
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
    assert res.get_json()["status"] == "healthy"


def test_auth_roles_and_mismatch_blocked(client):
    # Role mismatch must be rejected by backend
    res = client.post(
        "/api/auth/login",
        json={"identifier": "consumer@smartgrid.ai", "password": "Consumer@123", "role": "admin"},
    )
    assert res.status_code == 403

    # Consumer cannot access admin consumer list
    c_token = login_as(client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    res2 = client.get("/api/consumers", headers={"Authorization": f"Bearer {c_token}"})
    assert res2.status_code == 403


def test_consumer_registration_and_crud(client):
    # Public registration creates consumer
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Test Citizen",
            "email": "citizen@example.com",
            "phone": "9998887776",
            "address": "101 Grid Street",
            "connection_type": "Residential",
            "sanctioned_load": 5.0,
            "password": "Password123",
        },
    )
    assert reg.status_code == 201
    assert reg.get_json()["user"]["role"] == "consumer"

    # Admin CRUD on consumers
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

    updated = client.put(
        f"/api/consumers/{cid}",
        headers=headers,
        json={"phone": "9000000001"},
    )
    assert updated.status_code == 200
    assert updated.get_json()["consumer"]["phone"] == "9000000001"

    deleted = client.delete(f"/api/consumers/{cid}", headers=headers)
    assert deleted.status_code == 200


def test_meter_reading_validation_and_duplicate_check(client):
    a_token = login_as(client, "admin@smartgrid.ai", "Admin@123", "admin")
    headers = {"Authorization": f"Bearer {a_token}"}

    consumers = client.get("/api/consumers", headers=headers).get_json()["consumers"]
    c_db_id = consumers[0]["id"]

    # Invalid reading (current < previous)
    bad = client.post(
        "/api/readings",
        headers=headers,
        json={
            "consumer_db_id": c_db_id,
            "previous_reading": 500,
            "current_reading": 400,
            "reading_date": "2026-11-15",
        },
    )
    assert bad.status_code == 400

    # Valid reading
    good = client.post(
        "/api/readings",
        headers=headers,
        json={
            "consumer_db_id": c_db_id,
            "previous_reading": 20000,
            "current_reading": 20320,
            "reading_date": "2026-11-15",
        },
    )
    assert good.status_code == 201
    assert good.get_json()["reading"]["units_consumed"] == 320.0

    # Duplicate reading on same date
    dup = client.post(
        "/api/readings",
        headers=headers,
        json={
            "consumer_db_id": c_db_id,
            "previous_reading": 20320,
            "current_reading": 20500,
            "reading_date": "2026-11-15",
        },
    )
    assert dup.status_code == 409


def test_csv_upload_ml_detection_and_reports(client):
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

    # Run ML detection
    det = client.post("/api/ml/run-detection", headers=headers, json={"algorithm": "ensemble"})
    assert det.status_code == 200
    assert det.get_json()["summary"]["analyzed"] >= 10

    # Check model metrics
    met = client.get("/api/ml/metrics", headers=headers)
    assert met.status_code == 200
    assert "random_forest" in met.get_json()["metrics"]

    # Check PDF and CSV report export
    pdf_res = client.get("/api/reports/export?type=suspicious&format=pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.mimetype == "application/pdf"

    csv_res = client.get("/api/reports/export?type=usage&format=csv", headers=headers)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.mimetype


def test_officer_investigation_and_consumer_complaints(client):
    o_token = login_as(client, "officer@smartgrid.ai", "Officer@123", "officer")
    o_headers = {"Authorization": f"Bearer {o_token}"}

    cases = client.get("/api/investigations", headers=o_headers).get_json()["investigations"]
    assert len(cases) >= 1
    case_id = cases[0]["id"]

    upd = client.put(
        f"/api/investigations/{case_id}/update",
        headers=o_headers,
        json={"status": "Under Investigation", "notes": "Field team dispatched."},
    )
    assert upd.status_code == 200
    assert upd.get_json()["investigation"]["status"] == "Under Investigation"

    # Consumer complaint workflow
    c_token = login_as(client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    c_headers = {"Authorization": f"Bearer {c_token}"}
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
