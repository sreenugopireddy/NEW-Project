import os
import sys
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.services.seed_service import seed_database
from app.services.simulator_service import simulator
from app.utils.rate_limit import reset_rate_limits
from config import TestConfig


@pytest.fixture
def sim_client(tmp_path):
    reset_rate_limits()
    simulator.stop()

    class FileSimApiConfig(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'sim_api.db'}"

    app = create_app(FileSimApiConfig)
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


def test_simulator_endpoints_require_auth_and_admin_role(sim_client):
    endpoints = [
        ("GET", "/api/admin/simulator/status"),
        ("POST", "/api/admin/simulator/start"),
        ("POST", "/api/admin/simulator/pause"),
        ("POST", "/api/admin/simulator/resume"),
        ("POST", "/api/admin/simulator/stop"),
        ("GET", "/api/admin/simulator/readings"),
        ("GET", "/api/admin/simulator/meters"),
    ]

    # Unauthenticated -> 401
    for method, url in endpoints:
        res = sim_client.get(url) if method == "GET" else sim_client.post(url)
        assert res.status_code == 401

    # Officer & Consumer -> 403
    o_token = _login(sim_client, "officer@smartgrid.ai", "Officer@123", "officer")
    c_token = _login(sim_client, "consumer@smartgrid.ai", "Consumer@123", "consumer")

    for tok in (o_token, c_token):
        headers = {"Authorization": f"Bearer {tok}"}
        for method, url in endpoints:
            res = (
                sim_client.get(url, headers=headers)
                if method == "GET"
                else sim_client.post(url, headers=headers, json={})
            )
            assert res.status_code == 403


def test_simulator_start_validates_inputs(sim_client):
    a_token = _login(sim_client, "admin@smartgrid.ai", "Admin@123", "admin")
    headers = {"Authorization": f"Bearer {a_token}"}

    bad_payloads = [
        {"num_meters": 0, "interval_seconds": 4, "scenario": "normal"},
        {"num_meters": 100, "interval_seconds": 4, "scenario": "normal"},
        {"num_meters": True, "interval_seconds": 4, "scenario": "normal"},
        {"num_meters": 5, "interval_seconds": 1.0, "scenario": "normal"},
        {"num_meters": 5, "interval_seconds": 9.0, "scenario": "normal"},
        {"num_meters": 5, "interval_seconds": 4.0, "scenario": "invalid"},
    ]
    for payload in bad_payloads:
        res = sim_client.post("/api/admin/simulator/start", headers=headers, json=payload)
        assert res.status_code == 400


def test_admin_simulator_lifecycle_duplicate_start_and_listings(sim_client):
    a_token = _login(sim_client, "admin@smartgrid.ai", "Admin@123", "admin")
    headers = {"Authorization": f"Bearer {a_token}"}

    try:
        # Initial status
        st0 = sim_client.get("/api/admin/simulator/status", headers=headers)
        assert st0.status_code == 200
        assert st0.get_json()["simulator"]["state"] == "stopped"

        # Start simulator
        start1 = sim_client.post(
            "/api/admin/simulator/start",
            headers=headers,
            json={"num_meters": 4, "interval_seconds": 3.0, "scenario": "normal"},
        )
        assert start1.status_code == 200
        assert start1.get_json()["simulator"]["state"] == "running"
        assert start1.get_json()["simulator"]["already_running"] is False
        thread_ref = simulator._thread

        # Duplicate start does not spawn another thread
        start2 = sim_client.post(
            "/api/admin/simulator/start",
            headers=headers,
            json={"num_meters": 4, "interval_seconds": 3.0, "scenario": "anomaly"},
        )
        assert start2.status_code == 200
        assert start2.get_json()["simulator"]["already_running"] is True
        assert simulator._thread is thread_ref

        # Pause & Resume
        paused = sim_client.post("/api/admin/simulator/pause", headers=headers)
        assert paused.status_code == 200
        assert paused.get_json()["simulator"]["state"] == "paused"

        resumed = sim_client.post("/api/admin/simulator/resume", headers=headers)
        assert resumed.status_code == 200
        assert resumed.get_json()["simulator"]["state"] == "running"

        # Generate a deterministic tick via service to verify readings & meters APIs
        with sim_client.application.app_context():
            simulator.generate_tick(num_meters=4, scenario="anomaly", interval_seconds=3.0)

        meters_res = sim_client.get("/api/admin/simulator/meters?status=Active", headers=headers)
        assert meters_res.status_code == 200
        meters_data = meters_res.get_json()
        assert meters_data["provenance"] == "SIMULATED"
        assert meters_data["summary"]["active"] == 4
        assert len(meters_data["meters"]) == 4

        readings_res = sim_client.get("/api/admin/simulator/readings?page=1&per_page=10", headers=headers)
        assert readings_res.status_code == 200
        readings_data = readings_res.get_json()
        assert readings_data["provenance"] == "SIMULATED"
        assert readings_data["pagination"]["total"] >= 4
        assert all(r["provenance"] == "SIMULATED" for r in readings_data["readings"])

        # Filter readings by scenario=anomaly
        anom_res = sim_client.get("/api/admin/simulator/readings?scenario=anomaly", headers=headers)
        assert anom_res.status_code == 200
        assert all(r["scenario"] == "anomaly" for r in anom_res.get_json()["readings"])
    finally:
        stopped = sim_client.post("/api/admin/simulator/stop", headers=headers)
        assert stopped.status_code == 200
        assert stopped.get_json()["simulator"]["state"] == "stopped"
