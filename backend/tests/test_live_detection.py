import os
import sys
from datetime import datetime, timedelta, timezone
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.models import Consumer, Investigation, Officer, SimulatedAlert, VirtualMeter
from app.services.live_detection_service import evaluate_simulated_window
from app.services.seed_service import seed_database
from app.services.simulator_service import simulator
from app.utils.rate_limit import reset_rate_limits
from config import TestConfig


@pytest.fixture
def live_client(tmp_path):
    reset_rate_limits()
    simulator.stop()

    class FileLiveConfig(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'live_detect.db'}"

    app = create_app(FileLiveConfig)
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


def test_live_detection_normal_vs_anomaly_and_duplicate_prevention(live_client):
    with live_client.application.app_context():
        base_ts = datetime(2026, 12, 12, 11, 0, 0, tzinfo=timezone.utc)

        # 1. Normal ticks should not generate unnecessary false alerts
        for step in range(3):
            simulator.generate_tick(
                num_meters=3,
                scenario="normal",
                interval_seconds=4.0,
                recorded_at=base_ts + timedelta(seconds=step * 4),
            )
        assert SimulatedAlert.query.count() == 0

        # 2. Anomaly tick triggers live ML detection and creates SIMULATED alert(s)
        simulator.generate_tick(
            num_meters=3,
            scenario="anomaly",
            interval_seconds=4.0,
            recorded_at=base_ts + timedelta(seconds=12),
        )
        first_count = SimulatedAlert.query.count()
        assert first_count >= 1
        alert = SimulatedAlert.query.first()
        assert alert.provenance == "SIMULATED"
        assert "Isolation Forest" in alert.model_used
        assert "not confirmed electricity theft" in alert.advisory_note

        # 3. Re-running evaluate_simulated_window on same window must prevent duplicate alerts
        dup_alerts = evaluate_simulated_window()
        assert dup_alerts == []
        assert SimulatedAlert.query.count() == first_count


def test_live_alerts_and_readings_role_isolation(live_client):
    a_token = _login(live_client, "admin@smartgrid.ai", "Admin@123", "admin")
    o_token = _login(live_client, "officer@smartgrid.ai", "Officer@123", "officer")
    c_token = _login(live_client, "consumer@smartgrid.ai", "Consumer@123", "consumer")

    a_headers = {"Authorization": f"Bearer {a_token}"}
    o_headers = {"Authorization": f"Bearer {o_token}"}
    c_headers = {"Authorization": f"Bearer {c_token}"}

    with live_client.application.app_context():
        base_ts = datetime(2026, 12, 12, 11, 5, 0, tzinfo=timezone.utc)
        # Generate anomaly ticks across 4 meters (CON-1001..CON-1004)
        for step in range(3):
            simulator.generate_tick(
                num_meters=4,
                scenario="anomaly",
                interval_seconds=4.0,
                recorded_at=base_ts + timedelta(seconds=step * 4),
            )

        # Find which consumers are assigned to officer@smartgrid.ai
        officer = Officer.query.filter_by(email="officer@smartgrid.ai").first()
        assigned_consumer_db_ids = {
            inv.consumer_db_id
            for inv in Investigation.query.filter_by(officer_db_id=officer.id).all()
        }
        consumer = Consumer.query.filter_by(email="consumer@smartgrid.ai").first()

    # Admin sees all simulated alerts and can trigger on-demand detection
    admin_alerts = live_client.get("/api/admin/simulator/alerts", headers=a_headers)
    assert admin_alerts.status_code == 200
    assert admin_alerts.get_json()["provenance"] == "SIMULATED"
    assert admin_alerts.get_json()["summary"]["total_alerts"] >= 1

    detect_res = live_client.post("/api/admin/simulator/detect", headers=a_headers)
    assert detect_res.status_code == 200

    # Officer sees ONLY alerts & readings for assigned consumers, and is blocked from admin alerts
    assert live_client.get("/api/admin/simulator/alerts", headers=o_headers).status_code == 403
    off_alerts = live_client.get("/api/officer/live/alerts", headers=o_headers)
    assert off_alerts.status_code == 200
    for a in off_alerts.get_json()["alerts"]:
        assert a["consumer_db_id"] in assigned_consumer_db_ids

    off_readings = live_client.get("/api/officer/live/readings", headers=o_headers)
    assert off_readings.status_code == 200
    assert off_readings.get_json()["provenance"] == "SIMULATED"

    # Consumer sees ONLY their own virtual meter alerts & readings, and is blocked from admin/officer endpoints
    assert live_client.get("/api/admin/simulator/alerts", headers=c_headers).status_code == 403
    assert live_client.get("/api/officer/live/alerts", headers=c_headers).status_code == 403

    con_alerts = live_client.get("/api/consumer/live/alerts", headers=c_headers)
    assert con_alerts.status_code == 200
    assert con_alerts.get_json()["provenance"] == "SIMULATED"
    for a in con_alerts.get_json()["alerts"]:
        assert a["meter_id"] == "VMTR-1001"

    con_readings = live_client.get("/api/consumer/live/readings", headers=c_headers)
    assert con_readings.status_code == 200
    assert con_readings.get_json()["meter"]["consumer_db_id"] == consumer.id
    assert all(r["consumer_id"] == consumer.consumer_id for r in con_readings.get_json()["readings"])
