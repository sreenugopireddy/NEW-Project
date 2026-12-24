import logging
import math
import random
import threading
from datetime import datetime, timezone
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models import Consumer, VirtualMeter, SimulatedMeterReading

logger = logging.getLogger(__name__)


class SoftwareMeterSimulator:
    """
    Software-only configurable electricity meter simulator.
    Generates realistic time-series readings for virtual consumers/meters
    without any physical hardware, storing records marked as SIMULATED in SQLite.
    """

    def __init__(self):
        self._lock = threading.RLock()
        self._stop_event = threading.Event()
        self._pause_event = threading.Event()
        self._thread: threading.Thread | None = None

        self._state = "stopped"  # stopped | running | paused
        self._num_meters = 5
        self._interval_seconds = 4.0
        self._scenario = "normal"  # normal | anomaly
        self._total_generated = 0
        self._last_tick_at: str | None = None
        self._rng = random.Random(42)

    def get_status(self) -> dict:
        with self._lock:
            return {
                "state": self._state,
                "num_meters": self._num_meters,
                "interval_seconds": self._interval_seconds,
                "scenario": self._scenario,
                "total_generated": self._total_generated,
                "last_tick_at": self._last_tick_at,
                "provenance": "SIMULATED",
                "hardware_required": False,
            }

    def ensure_virtual_meters(self, num_meters: int) -> list[VirtualMeter]:
        """Provision or activate up to `num_meters` unique virtual meters without altering existing Consumer rows."""
        count = max(1, min(25, int(num_meters)))
        existing_consumers = Consumer.query.order_by(Consumer.id.asc()).all()

        meters: list[VirtualMeter] = []
        for idx in range(1, count + 1):
            meter_id = f"VMTR-{1000 + idx}"
            vm = VirtualMeter.query.filter_by(meter_id=meter_id).first()
            if vm is None:
                linked = existing_consumers[idx - 1] if idx - 1 < len(existing_consumers) else None
                conn_type = linked.connection_type if linked else (
                    "Residential" if idx % 3 != 0 else ("Commercial" if idx % 2 == 0 else "Industrial")
                )
                load_kw = linked.sanctioned_load if linked else (
                    5.0 if conn_type == "Residential" else (15.0 if conn_type == "Commercial" else 45.0)
                )
                base_kw = 1.4 if conn_type == "Residential" else (4.2 if conn_type == "Commercial" else 14.5)

                vm = VirtualMeter(
                    meter_id=meter_id,
                    consumer_db_id=linked.id if linked else None,
                    consumer_id=linked.consumer_id if linked else f"VCON-{1000 + idx}",
                    consumer_name=linked.full_name if linked else f"Virtual Consumer {idx}",
                    connection_type=conn_type,
                    sanctioned_load=load_kw,
                    baseline_kw=base_kw,
                    last_cumulative_kwh=round(1000.0 + idx * 125.0, 2),
                    last_sequence=0,
                    status="Active",
                    is_simulated=True,
                )
                db.session.add(vm)
                db.session.flush()
            else:
                vm.status = "Active"
            meters.append(vm)

        # Mark any extra virtual meters beyond `count` as Inactive (never delete historical data)
        extra_meters = VirtualMeter.query.filter(
            ~VirtualMeter.meter_id.in_([m.meter_id for m in meters])
        ).all()
        for em in extra_meters:
            em.status = "Inactive"

        db.session.commit()
        return meters

    def generate_tick(
        self,
        num_meters: int | None = None,
        scenario: str | None = None,
        interval_seconds: float | None = None,
        recorded_at: datetime | None = None,
    ) -> list[dict]:
        """Generate one batch of simulated readings for all active virtual meters."""
        with self._lock:
            target_meters = max(1, min(25, int(num_meters if num_meters is not None else self._num_meters)))
            active_scenario = (scenario or self._scenario).strip().lower()
            if active_scenario not in ("normal", "anomaly"):
                active_scenario = "normal"
            step_seconds = float(interval_seconds if interval_seconds is not None else self._interval_seconds)
            step_seconds = max(1.0, min(15.0, step_seconds))

            meters = self.ensure_virtual_meters(target_meters)
            ts = recorded_at or datetime.now(timezone.utc)
            created_records: list[dict] = []

            # Realistic diurnal factor based on time of day
            hour_angle = ((ts.hour * 3600 + ts.minute * 60 + ts.second) / 86400.0) * 2.0 * math.pi
            diurnal = 1.0 + 0.18 * math.sin(hour_angle - math.pi / 2.0)

            for idx, vm in enumerate(meters):
                next_seq = vm.last_sequence + 1
                noise = self._rng.uniform(0.92, 1.08)
                power_kw = vm.baseline_kw * diurnal * noise
                voltage = 230.0 + self._rng.uniform(-3.5, 3.5)
                event_flag = 0
                row_scenario = "normal"

                # In anomaly scenario, every 3rd meter (or first meter when count < 3) exhibits anomalous drop/spike
                is_test_anomaly_meter = active_scenario == "anomaly" and (idx % 3 == 0)
                if is_test_anomaly_meter:
                    row_scenario = "anomaly"
                    if next_seq % 2 == 0:
                        # Simulated bypass / sharp drop
                        power_kw = vm.baseline_kw * self._rng.uniform(0.12, 0.30)
                        event_flag = 1
                    else:
                        # Simulated overload / erratic spike
                        power_kw = vm.baseline_kw * self._rng.uniform(2.1, 2.7)
                        event_flag = 1
                    voltage = 216.0 + self._rng.uniform(-4.0, 4.0)

                # Scale energy increment so each 3-5s tick shows observable kWh progression
                # (represents scaled telemetry interval while keeping power_kw realistic)
                units = round(max(0.001, power_kw * (step_seconds / 360.0)), 4)
                prev_r = round(vm.last_cumulative_kwh, 4)
                curr_r = round(prev_r + units, 4)

                reading = SimulatedMeterReading(
                    virtual_meter_db_id=vm.id,
                    meter_id=vm.meter_id,
                    consumer_id=vm.consumer_id,
                    sequence_number=next_seq,
                    previous_reading=prev_r,
                    current_reading=curr_r,
                    units_consumed=units,
                    power_kw=round(power_kw, 3),
                    voltage=round(voltage, 1),
                    scenario=row_scenario,
                    meter_event_flag=event_flag,
                    provenance="SIMULATED",
                    recorded_at=ts,
                )
                try:
                    db.session.add(reading)
                    vm.last_cumulative_kwh = curr_r
                    vm.last_sequence = next_seq
                    db.session.flush()
                    created_records.append(reading.to_dict())
                except IntegrityError:
                    db.session.rollback()
                    continue

            db.session.commit()

            self._total_generated += len(created_records)
            self._last_tick_at = ts.isoformat()

            if created_records:
                try:
                    from app.services.live_detection_service import evaluate_simulated_window
                    evaluate_simulated_window()
                except Exception:
                    logger.exception("Live simulated ML detection failed for tick")

            return created_records

    def _run_loop(self, app):
        while not self._stop_event.is_set():
            if not self._pause_event.is_set():
                try:
                    with app.app_context():
                        self.generate_tick()
                except Exception:
                    logger.exception("Simulator background tick failed")
                finally:
                    with app.app_context():
                        db.session.remove()
            with self._lock:
                wait_sec = self._interval_seconds
            self._stop_event.wait(wait_sec)

    def start(self, app, num_meters: int = 5, interval_seconds: float = 4.0, scenario: str = "normal") -> dict:
        with self._lock:
            self._num_meters = max(1, min(25, int(num_meters)))
            self._interval_seconds = max(3.0, min(5.0, float(interval_seconds)))
            self._scenario = scenario if scenario in ("normal", "anomaly") else "normal"

            if self._thread is not None and self._thread.is_alive():
                self._pause_event.clear()
                self._state = "running"
                return self.get_status()

            self._stop_event.clear()
            self._pause_event.clear()
            self._state = "running"
            self._thread = threading.Thread(
                target=self._run_loop,
                args=(app,),
                name="SmartGridSimulatorThread",
                daemon=True,
            )
            self._thread.start()
        return self.get_status()

    def pause(self) -> dict:
        with self._lock:
            if self._state == "running":
                self._pause_event.set()
                self._state = "paused"
        return self.get_status()

    def resume(self) -> dict:
        with self._lock:
            if self._state == "paused":
                self._pause_event.clear()
                self._state = "running"
        return self.get_status()

    def stop(self) -> dict:
        thread_to_join = None
        with self._lock:
            self._stop_event.set()
            self._pause_event.clear()
            self._state = "stopped"
            thread_to_join = self._thread
            self._thread = None
        if thread_to_join and thread_to_join.is_alive():
            thread_to_join.join(timeout=2.0)
        return self.get_status()


simulator = SoftwareMeterSimulator()
