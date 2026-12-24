import os
import sys
from datetime import datetime, timezone
import pytest
from sqlalchemy.exc import IntegrityError

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.models import MeterReading, SimulatedMeterReading, VirtualMeter
from app.services.seed_service import seed_database
from app.services.simulator_service import SoftwareMeterSimulator
from config import TestConfig


@pytest.fixture
def sim_app():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        seed_database()
        yield app
        db.session.remove()
        db.drop_all()


def test_simulator_generates_unique_virtual_meters_and_simulated_readings(sim_app):
    sim = SoftwareMeterSimulator()
    with sim_app.app_context():
        existing_manual_count = MeterReading.query.count()

        batch1 = sim.generate_tick(num_meters=4, scenario="normal", interval_seconds=4.0)
        assert len(batch1) == 4
        meter_ids = {row["meter_id"] for row in batch1}
        assert len(meter_ids) == 4
        assert all(row["provenance"] == "SIMULATED" for row in batch1)
        assert all(row["scenario"] == "normal" for row in batch1)
        assert all(row["units_consumed"] > 0 for row in batch1)

        batch2 = sim.generate_tick(num_meters=4, scenario="anomaly", interval_seconds=4.0)
        assert len(batch2) == 4
        assert any(row["scenario"] == "anomaly" and row["meter_event_flag"] == 1 for row in batch2)

        # Must never overwrite existing MeterReading or prior SimulatedMeterReading rows
        assert MeterReading.query.count() == existing_manual_count
        assert SimulatedMeterReading.query.count() == 8
        assert VirtualMeter.query.filter_by(status="Active").count() == 4


def test_simulator_prevents_duplicate_readings(sim_app):
    sim = SoftwareMeterSimulator()
    with sim_app.app_context():
        ts = datetime(2026, 12, 12, 10, 0, 0, tzinfo=timezone.utc)
        batch = sim.generate_tick(num_meters=2, scenario="normal", recorded_at=ts)
        assert len(batch) == 2

        first_vm = VirtualMeter.query.filter_by(meter_id=batch[0]["meter_id"]).first()
        dup = SimulatedMeterReading(
            virtual_meter_db_id=first_vm.id,
            meter_id=first_vm.meter_id,
            consumer_id=first_vm.consumer_id,
            sequence_number=batch[0]["sequence_number"],
            previous_reading=batch[0]["previous_reading"],
            current_reading=batch[0]["current_reading"],
            units_consumed=batch[0]["units_consumed"],
            power_kw=batch[0]["power_kw"],
            voltage=230.0,
            scenario="normal",
            meter_event_flag=0,
            provenance="SIMULATED",
            recorded_at=ts,
        )
        db.session.add(dup)
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_simulator_lifecycle_prevents_duplicate_threads(tmp_path):
    class FileSimConfig(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'sim_lifecycle.db'}"

    app = create_app(FileSimConfig)
    with app.app_context():
        db.create_all()
        seed_database()

    sim = SoftwareMeterSimulator()
    try:
        s1 = sim.start(app, num_meters=3, interval_seconds=3.0, scenario="normal")
        assert s1["state"] == "running"
        t1 = sim._thread

        # Calling start again must not spawn a second thread
        s2 = sim.start(app, num_meters=3, interval_seconds=3.0, scenario="normal")
        assert s2["state"] == "running"
        assert sim._thread is t1

        p = sim.pause()
        assert p["state"] == "paused"

        r = sim.resume()
        assert r["state"] == "running"
    finally:
        st = sim.stop()
        assert st["state"] == "stopped"
