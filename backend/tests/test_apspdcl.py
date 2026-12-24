import io
import os
import sys
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.models import ActivityLog
from app.services.seed_service import seed_database
from app.services.simulator_service import simulator
from app.utils.rate_limit import reset_rate_limits
from config import TestConfig


@pytest.fixture
def ap_client(tmp_path):
    reset_rate_limits()
    simulator.stop()

    class FileApspdclConfig(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'apspdcl_test.db'}"

    app = create_app(FileApspdclConfig)
    with app.app_context():
        db.create_all()
        seed_database()
        yield app.test_client()
        simulator.stop()
        db.session.remove()
        db.drop_all()


def _login(client, identifier, password, role):
    res = client.post(
        "/api/auth/login",
        json={"identifier": identifier, "password": password, "role": role},
    )
    assert res.status_code == 200
    return res.get_json()["access_token"]


def test_apspdcl_missing_api_config_reports_not_connected(ap_client):
    c_token = _login(ap_client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    res = ap_client.get("/api/apspdcl/status", headers={"Authorization": f"Bearer {c_token}"})
    assert res.status_code == 200
    ap = res.get_json()["apspdcl"]
    assert ap["connected"] is False
    assert ap["status_label"] == "REAL DATA NOT CONNECTED"
    assert ap["message"] == "APSPDCL LIVE DATA NOT CONNECTED — AUTHORIZED DATA ACCESS REQUIRED."


def test_genuine_csv_import_validation_duplicates_and_masking(ap_client):
    c_token = _login(ap_client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    headers = {"Authorization": f"Bearer {c_token}"}

    # Missing consent -> 400
    no_consent = ap_client.post(
        "/api/apspdcl/import",
        headers=headers,
        data={"file": (io.BytesIO(b"timestamp,meter_id,units_kwh\n2026-12-01,HH123456,10\n"), "hh.csv"), "consent_confirmed": "false"},
        content_type="multipart/form-data",
    )
    assert no_consent.status_code == 400

    # Unsupported extension -> 400
    bad_ext = ap_client.post(
        "/api/apspdcl/import",
        headers=headers,
        data={"file": (io.BytesIO(b"abc"), "hh.txt"), "consent_confirmed": "true"},
        content_type="multipart/form-data",
    )
    assert bad_ext.status_code == 400

    # Valid CSV with 1 duplicate, 1 missing kWh, 1 invalid timestamp, 1 negative kWh, and 4 valid rows
    csv_body = (
        "timestamp,meter_id,units_kwh\n"
        "2026-12-01T08:00:00Z,APHH-987654,12.5\n"
        "2026-12-01T08:00:00Z,APHH-987654,12.5\n"
        "2026-12-02T08:00:00Z,APHH-987654,\n"
        "not-a-date,APHH-987654,11.0\n"
        "2026-12-03T08:00:00Z,APHH-987654,-4.0\n"
        "2026-12-04T08:00:00Z,APHH-987654,14.2\n"
        "2026-12-05T08:00:00Z,APHH-987654,13.8\n"
        "2026-12-06T08:00:00Z,APHH-987654,11.4\n"
    ).encode("utf-8")

    up = ap_client.post(
        "/api/apspdcl/import",
        headers=headers,
        data={"file": (io.BytesIO(csv_body), "apspdcl_household.csv"), "consent_confirmed": "true"},
        content_type="multipart/form-data",
    )
    assert up.status_code == 201
    batch = up.get_json()["batch"]
    assert batch["data_source"] == "REAL_AUTHORIZED_IMPORT"
    assert batch["valid_rows"] == 4
    assert batch["duplicate_rows"] == 1
    assert batch["missing_rows"] == 1
    assert batch["invalid_rows"] == 2

    # Full meter ID must NOT appear in activity logs
    with ap_client.application.app_context():
        logs = ActivityLog.query.order_by(ActivityLog.id.desc()).all()
        assert any("******7654" in (l.details or "") for l in logs)
        assert not any("APHH-987654" in (l.details or "") for l in logs)


def test_household_isolation_permissions_simulated_separation_and_ml_eval(ap_client):
    c1_token = _login(ap_client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    c2_token = _login(ap_client, "ananya@smartgrid.ai", "Consumer@123", "consumer")
    o_token = _login(ap_client, "officer@smartgrid.ai", "Officer@123", "officer")

    # Officer cannot import consumer household files
    off_imp = ap_client.post(
        "/api/apspdcl/import",
        headers={"Authorization": f"Bearer {o_token}"},
        data={"file": (io.BytesIO(b"timestamp,meter_id,units_kwh\n2026-12-01,M1,5\n"), "hh.csv"), "consent_confirmed": "true"},
        content_type="multipart/form-data",
    )
    assert off_imp.status_code == 403

    # Consumer 1 imports 4 genuine records
    csv1 = (
        "timestamp,meter_id,units_kwh\n"
        "2026-12-01T00:00:00Z,HH-C1-001,10.0\n"
        "2026-12-02T00:00:00Z,HH-C1-001,11.0\n"
        "2026-12-03T00:00:00Z,HH-C1-001,10.5\n"
        "2026-12-04T00:00:00Z,HH-C1-001,2.0\n"
    ).encode("utf-8")
    res1 = ap_client.post(
        "/api/apspdcl/import",
        headers={"Authorization": f"Bearer {c1_token}"},
        data={"file": (io.BytesIO(csv1), "c1.csv"), "consent_confirmed": "true"},
        content_type="multipart/form-data",
    )
    assert res1.status_code == 201

    # Also generate SIMULATED readings to verify they are NEVER mixed into genuine records
    with ap_client.application.app_context():
        simulator.generate_tick(num_meters=3, scenario="anomaly", interval_seconds=4.0)

    # Consumer 2 must see 0 of Consumer 1's records
    c2_recs = ap_client.get("/api/apspdcl/records", headers={"Authorization": f"Bearer {c2_token}"})
    assert c2_recs.status_code == 200
    assert c2_recs.get_json()["total_records"] == 0

    # Consumer 1 sees only their 4 REAL_AUTHORIZED_IMPORT records (no SIMULATED data)
    c1_recs = ap_client.get("/api/apspdcl/records", headers={"Authorization": f"Bearer {c1_token}"})
    assert c1_recs.status_code == 200
    c1_data = c1_recs.get_json()
    assert c1_data["total_records"] == 4
    assert c1_data["data_classifications"] == ["REAL_AUTHORIZED_IMPORT"]
    assert len(c1_data["daily_summary"]) == 4
    assert len(c1_data["monthly_summary"]) == 1

    # Unsupervised ML evaluation reports no fake accuracy metrics when verified theft labels are unavailable
    eval_res = ap_client.post(
        "/api/apspdcl/evaluate",
        headers={"Authorization": f"Bearer {c1_token}"},
        json={"meter_id": "HH-C1-001"},
    )
    assert eval_res.status_code == 200
    ev = eval_res.get_json()["evaluation"]
    assert ev["sample_count"] == 4
    assert ev["data_source"] == ["REAL_AUTHORIZED_IMPORT"]
    assert ev["verified_theft_labels_available"] is False
    assert ev["accuracy_metrics"] is None
    assert "cannot be validated" in ev["supervised_validation_status"]
    assert "not proof of electricity theft" in ev["advisory_note"]


def test_multi_meter_registration_and_isolation(ap_client):
    c1_token = _login(ap_client, "consumer@smartgrid.ai", "Consumer@123", "consumer")
    c2_token = _login(ap_client, "ananya@smartgrid.ai", "Consumer@123", "consumer")
    a_token = _login(ap_client, "admin@smartgrid.ai", "Admin@123", "admin")

    r1 = ap_client.post(
        "/api/apspdcl/meters",
        headers={"Authorization": f"Bearer {c1_token}"},
        json={"meter_id": "HH-MULTI-01", "meter_type": "Single-Phase", "household_label": "Unit 1"},
    )
    assert r1.status_code == 201
    assert r1.get_json()["meter"]["meter_id"] == "HH-MULTI-01"

    r2 = ap_client.post(
        "/api/apspdcl/meters",
        headers={"Authorization": f"Bearer {c2_token}"},
        json={"meter_id": "HH-MULTI-02", "meter_type": "Three-Phase", "household_label": "Unit 2"},
    )
    assert r2.status_code == 201

    c1_list = ap_client.get("/api/apspdcl/meters", headers={"Authorization": f"Bearer {c1_token}"}).get_json()["meters"]
    assert [m["meter_id"] for m in c1_list] == ["HH-MULTI-01"]

    admin_list = ap_client.get("/api/apspdcl/meters", headers={"Authorization": f"Bearer {a_token}"}).get_json()["meters"]
    assert {m["meter_id"] for m in admin_list} >= {"HH-MULTI-01", "HH-MULTI-02"}


def test_tamper_event_parsing_vs_ordinary_consumption_and_anti_spoofing(ap_client):
    a_token = _login(ap_client, "admin@smartgrid.ai", "Admin@123", "admin")
    o_token = _login(ap_client, "officer@smartgrid.ai", "Officer@123", "officer")
    c_token = _login(ap_client, "consumer@smartgrid.ai", "Consumer@123", "consumer")

    # Anti-spoofing: synthetic/test-fixture marker cannot be imported as REAL_AUTHORIZED_IMPORT
    spoof_csv = (
        "timestamp,meter_id,units_kwh,data_source\n"
        "2026-12-01T08:00:00Z,HH-SPOOF-01,10.0,SYNTHETIC\n"
    ).encode("utf-8")
    spoof_res = ap_client.post(
        "/api/apspdcl/import",
        headers={"Authorization": f"Bearer {a_token}"},
        data={"file": (io.BytesIO(spoof_csv), "synthetic_demo.csv"), "consent_confirmed": "true"},
        content_type="multipart/form-data",
    )
    assert spoof_res.status_code == 400

    # TEST_FIXTURE allowed only when explicitly marked TEST_FIXTURE (never mixed into genuine records)
    fixture_csv = (
        "timestamp,meter_id,units_kwh\n"
        "2026-12-01T08:00:00Z,FIX-MTR-01,9.5\n"
    ).encode("utf-8")
    fix_res = ap_client.post(
        "/api/apspdcl/import",
        headers={"Authorization": f"Bearer {a_token}"},
        data={
            "file": (io.BytesIO(fixture_csv), "fixture.csv"),
            "consent_confirmed": "true",
            "data_source": "TEST_FIXTURE",
        },
        content_type="multipart/form-data",
    )
    assert fix_res.status_code == 201
    assert fix_res.get_json()["batch"]["data_source"] == "TEST_FIXTURE"

    # Genuine multi-meter CSV: 1 meter with COVER_OPEN, 1 meter with ordinary consumption (no tamper event)
    genuine_csv = (
        "timestamp,meter_id,units_kwh,tamper_code\n"
        "2026-12-01T08:00:00Z,HH-REAL-A,12.0,\n"
        "2026-12-02T08:00:00Z,HH-REAL-A,11.5,\n"
        "2026-12-03T08:00:00Z,HH-REAL-A,11.8,\n"
        "2026-12-04T08:00:00Z,HH-REAL-A,1.2,\n"
        "2026-12-01T09:00:00Z,HH-REAL-B,15.0,COVER_OPEN\n"
        "2026-12-02T09:00:00Z,HH-REAL-B,14.8,\n"
    ).encode("utf-8")
    imp_res = ap_client.post(
        "/api/apspdcl/import",
        headers={"Authorization": f"Bearer {a_token}"},
        data={"file": (io.BytesIO(genuine_csv), "apspdcl_multi.csv"), "consent_confirmed": "true"},
        content_type="multipart/form-data",
    )
    assert imp_res.status_code == 201
    import json
    val_report = json.loads(imp_res.get_json()["batch"]["validation_report"])
    assert val_report["tamper_events_reported"] == 1

    # Evaluate Engine A per-meter anomalies
    eval_res = ap_client.post(
        "/api/apspdcl/evaluate",
        headers={"Authorization": f"Bearer {a_token}"},
        json={},
    )
    assert eval_res.status_code == 200

    # Officer & Admin can access investigation dashboard; Consumer gets 403
    c_dash = ap_client.get("/api/apspdcl/investigation-dashboard", headers={"Authorization": f"Bearer {c_token}"})
    assert c_dash.status_code == 403

    o_dash = ap_client.get("/api/apspdcl/investigation-dashboard", headers={"Authorization": f"Bearer {o_token}"})
    assert o_dash.status_code == 200
    dash = o_dash.get_json()
    assert dash["apspdcl"]["status_label"] == "REAL DATA NOT CONNECTED"
    assert dash["meter_summary"]["total_meters"] >= 2
    # Only HH-REAL-B has a documented COVER_OPEN tamper event; HH-REAL-A ordinary rows do not invent tamper events
    assert len(dash["tamper_events"]) == 1
    assert dash["tamper_events"][0]["meter_id"] == "HH-REAL-B"
    assert dash["tamper_events"][0]["event_code"] == "COVER_OPEN"
    # TEST_FIXTURE records must NOT leak into genuine latest_readings
    assert all(r["data_source"] in {"REAL_AUTHORIZED_IMPORT", "REAL_APSPDCL_API"} for r in dash["latest_readings"])


def test_authorized_ingest_endpoint_returns_503_when_unconfigured(ap_client):
    a_token = _login(ap_client, "admin@smartgrid.ai", "Admin@123", "admin")
    o_token = _login(ap_client, "officer@smartgrid.ai", "Officer@123", "officer")

    off_res = ap_client.post(
        "/api/apspdcl/ingest",
        headers={"Authorization": f"Bearer {o_token}"},
        json={"records": []},
    )
    assert off_res.status_code == 403

    adm_res = ap_client.post(
        "/api/apspdcl/ingest",
        headers={"Authorization": f"Bearer {a_token}"},
        json={"records": [{"meter_id": "HH-1", "timestamp": "2026-12-01T10:00:00Z", "units_kwh": 5.0}]},
    )
    assert adm_res.status_code == 503
    assert adm_res.get_json()["status_label"] == "REAL DATA NOT CONNECTED"

