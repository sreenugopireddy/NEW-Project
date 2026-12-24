from datetime import datetime, timezone
from werkzeug.security import generate_password_hash, check_password_hash
from app.extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    user_code = db.Column(db.String(32), unique=True, nullable=False, index=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(256), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # admin, officer, consumer
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    email_verified = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    consumer_profile = db.relationship("Consumer", backref="user", uselist=False, cascade="all, delete-orphan")
    officer_profile = db.relationship("Officer", backref="user", uselist=False, cascade="all, delete-orphan")
    notifications = db.relationship("Notification", backref="user", lazy="dynamic", cascade="all, delete-orphan")
    activity_logs = db.relationship("ActivityLog", backref="user", lazy="dynamic")
    reset_tokens = db.relationship("PasswordResetToken", backref="user", lazy="dynamic", cascade="all, delete-orphan")
    verification_tokens = db.relationship("EmailVerificationToken", backref="user", lazy="dynamic", cascade="all, delete-orphan")

    def set_password(self, password: str):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    def to_dict(self):
        return {
            "id": self.id,
            "user_code": self.user_code,
            "full_name": self.full_name,
            "email": self.email,
            "role": self.role,
            "is_active": self.is_active,
            "email_verified": self.email_verified,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Consumer(db.Model):
    __tablename__ = "consumers"

    id = db.Column(db.Integer, primary_key=True)
    consumer_id = db.Column(db.String(32), unique=True, nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=True, unique=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    phone = db.Column(db.String(25), nullable=False)
    address = db.Column(db.String(255), nullable=False)
    meter_number = db.Column(db.String(40), unique=True, nullable=False, index=True)
    connection_type = db.Column(db.String(30), nullable=False, default="Residential")  # Residential, Commercial, Industrial
    sanctioned_load = db.Column(db.Float, nullable=False, default=5.0)  # kW
    registration_date = db.Column(db.Date, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="Active")
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    readings = db.relationship("MeterReading", backref="consumer", lazy="dynamic", cascade="all, delete-orphan")
    bills = db.relationship("Bill", backref="consumer", lazy="dynamic", cascade="all, delete-orphan")
    detections = db.relationship("DetectionResult", backref="consumer", lazy="dynamic", cascade="all, delete-orphan")
    investigations = db.relationship("Investigation", backref="consumer", lazy="dynamic", cascade="all, delete-orphan")
    complaints = db.relationship("Complaint", backref="consumer", lazy="dynamic", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "consumer_id": self.consumer_id,
            "user_id": self.user_id,
            "full_name": self.full_name,
            "email": self.email,
            "phone": self.phone,
            "address": self.address,
            "meter_number": self.meter_number,
            "connection_type": self.connection_type,
            "sanctioned_load": self.sanctioned_load,
            "registration_date": self.registration_date.isoformat() if self.registration_date else None,
            "status": self.status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Officer(db.Model):
    __tablename__ = "officers"

    id = db.Column(db.Integer, primary_key=True)
    officer_id = db.Column(db.String(32), unique=True, nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    phone = db.Column(db.String(25), nullable=False)
    zone = db.Column(db.String(80), nullable=False, default="North Zone")
    designation = db.Column(db.String(80), nullable=False, default="Field Inspection Officer")
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    investigations = db.relationship("Investigation", backref="officer", lazy="dynamic")

    def to_dict(self):
        return {
            "id": self.id,
            "officer_id": self.officer_id,
            "user_id": self.user_id,
            "full_name": self.full_name,
            "email": self.email,
            "phone": self.phone,
            "zone": self.zone,
            "designation": self.designation,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class MeterReading(db.Model):
    __tablename__ = "meter_readings"

    id = db.Column(db.Integer, primary_key=True)
    consumer_db_id = db.Column(db.Integer, db.ForeignKey("consumers.id", ondelete="CASCADE"), nullable=False, index=True)
    meter_number = db.Column(db.String(40), nullable=False, index=True)
    previous_reading = db.Column(db.Float, nullable=False)
    current_reading = db.Column(db.Float, nullable=False)
    units_consumed = db.Column(db.Float, nullable=False)
    previous_month_units = db.Column(db.Float, nullable=False, default=0.0)
    reading_date = db.Column(db.Date, nullable=False, index=True)
    billing_amount = db.Column(db.Float, nullable=False, default=0.0)
    meter_event_flag = db.Column(db.Integer, nullable=False, default=0)  # 0=normal, 1=tamper/outage/event
    source = db.Column(db.String(30), nullable=False, default="manual")  # manual, csv, seed
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        db.UniqueConstraint("consumer_db_id", "reading_date", name="uq_consumer_reading_date"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "consumer_db_id": self.consumer_db_id,
            "consumer_id": self.consumer.consumer_id if self.consumer else None,
            "consumer_name": self.consumer.full_name if self.consumer else None,
            "meter_number": self.meter_number,
            "previous_reading": self.previous_reading,
            "current_reading": self.current_reading,
            "units_consumed": self.units_consumed,
            "previous_month_units": self.previous_month_units,
            "reading_date": self.reading_date.isoformat() if self.reading_date else None,
            "billing_amount": self.billing_amount,
            "meter_event_flag": self.meter_event_flag,
            "source": self.source,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Bill(db.Model):
    __tablename__ = "bills"

    id = db.Column(db.Integer, primary_key=True)
    bill_number = db.Column(db.String(40), unique=True, nullable=False, index=True)
    consumer_db_id = db.Column(db.Integer, db.ForeignKey("consumers.id", ondelete="CASCADE"), nullable=False, index=True)
    reading_id = db.Column(db.Integer, db.ForeignKey("meter_readings.id", ondelete="SET NULL"), nullable=True)
    billing_month = db.Column(db.String(20), nullable=False)  # YYYY-MM
    units_consumed = db.Column(db.Float, nullable=False)
    rate_per_unit = db.Column(db.Float, nullable=False)
    fixed_charge = db.Column(db.Float, nullable=False, default=50.0)
    tax_amount = db.Column(db.Float, nullable=False, default=0.0)
    total_amount = db.Column(db.Float, nullable=False)
    due_date = db.Column(db.Date, nullable=False)
    payment_status = db.Column(db.String(20), nullable=False, default="Unpaid")  # Paid, Unpaid, Overdue
    paid_at = db.Column(db.DateTime, nullable=True)
    is_demo_billing = db.Column(db.Boolean, default=True, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "bill_number": self.bill_number,
            "consumer_db_id": self.consumer_db_id,
            "consumer_id": self.consumer.consumer_id if self.consumer else None,
            "consumer_name": self.consumer.full_name if self.consumer else None,
            "meter_number": self.consumer.meter_number if self.consumer else None,
            "reading_id": self.reading_id,
            "billing_month": self.billing_month,
            "units_consumed": self.units_consumed,
            "rate_per_unit": self.rate_per_unit,
            "fixed_charge": self.fixed_charge,
            "tax_amount": self.tax_amount,
            "total_amount": self.total_amount,
            "due_date": self.due_date.isoformat() if self.due_date else None,
            "payment_status": self.payment_status,
            "paid_at": self.paid_at.isoformat() if self.paid_at else None,
            "is_demo_billing": self.is_demo_billing,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class DetectionResult(db.Model):
    __tablename__ = "detection_results"

    id = db.Column(db.Integer, primary_key=True)
    consumer_db_id = db.Column(db.Integer, db.ForeignKey("consumers.id", ondelete="CASCADE"), nullable=False, index=True)
    reading_id = db.Column(db.Integer, db.ForeignKey("meter_readings.id", ondelete="SET NULL"), nullable=True)
    model_used = db.Column(db.String(60), nullable=False)  # Random Forest, Isolation Forest, Ensemble
    prediction = db.Column(db.String(30), nullable=False)  # Normal, Suspicious
    risk_level = db.Column(db.String(20), nullable=False)  # Low, Medium, High, Critical
    anomaly_score = db.Column(db.Float, nullable=False)
    confidence_note = db.Column(db.String(200), nullable=True)
    contributing_indicators = db.Column(db.Text, nullable=False)  # JSON string
    dataset_source = db.Column(db.String(80), nullable=False, default="Synthetic Demo")
    is_experimental_alert = db.Column(db.Boolean, default=True, nullable=False)
    detection_date = db.Column(db.DateTime, default=utcnow, nullable=False, index=True)

    investigation = db.relationship("Investigation", backref="detection_result", uselist=False, cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "consumer_db_id": self.consumer_db_id,
            "consumer_id": self.consumer.consumer_id if self.consumer else None,
            "consumer_name": self.consumer.full_name if self.consumer else None,
            "meter_number": self.consumer.meter_number if self.consumer else None,
            "connection_type": self.consumer.connection_type if self.consumer else None,
            "reading_id": self.reading_id,
            "model_used": self.model_used,
            "prediction": self.prediction,
            "risk_level": self.risk_level,
            "anomaly_score": round(self.anomaly_score, 4),
            "confidence_note": self.confidence_note,
            "contributing_indicators": self.contributing_indicators,
            "dataset_source": self.dataset_source,
            "is_experimental_alert": self.is_experimental_alert,
            "detection_date": self.detection_date.isoformat() if self.detection_date else None,
            "investigation_status": self.investigation.status if self.investigation else "Pending",
            "investigation_id": self.investigation.id if self.investigation else None,
            "assigned_officer": self.investigation.officer.full_name if (self.investigation and self.investigation.officer) else None,
        }


class Investigation(db.Model):
    __tablename__ = "investigations"

    id = db.Column(db.Integer, primary_key=True)
    case_number = db.Column(db.String(40), unique=True, nullable=False, index=True)
    detection_id = db.Column(db.Integer, db.ForeignKey("detection_results.id", ondelete="CASCADE"), nullable=False, unique=True)
    consumer_db_id = db.Column(db.Integer, db.ForeignKey("consumers.id", ondelete="CASCADE"), nullable=False, index=True)
    officer_db_id = db.Column(db.Integer, db.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True, index=True)
    status = db.Column(db.String(30), nullable=False, default="Pending")  # Pending, Assigned, Under Investigation, Reviewed, Closed
    priority = db.Column(db.String(20), nullable=False, default="Medium")
    notes = db.Column(db.Text, nullable=True)
    inspection_report = db.Column(db.Text, nullable=True)
    evidence_file = db.Column(db.String(255), nullable=True)
    assigned_at = db.Column(db.DateTime, nullable=True)
    closed_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    updates = db.relationship(
        "InvestigationUpdate",
        back_populates="investigation",
        cascade="all, delete-orphan",
        order_by="InvestigationUpdate.created_at",
    )

    def to_dict(self):
        return {
            "id": self.id,
            "case_number": self.case_number,
            "detection_id": self.detection_id,
            "consumer_db_id": self.consumer_db_id,
            "consumer_id": self.consumer.consumer_id if self.consumer else None,
            "consumer_name": self.consumer.full_name if self.consumer else None,
            "consumer_email": self.consumer.email if self.consumer else None,
            "consumer_phone": self.consumer.phone if self.consumer else None,
            "consumer_address": self.consumer.address if self.consumer else None,
            "meter_number": self.consumer.meter_number if self.consumer else None,
            "officer_db_id": self.officer_db_id,
            "officer_id": self.officer.officer_id if self.officer else None,
            "officer_name": self.officer.full_name if self.officer else None,
            "status": self.status,
            "priority": self.priority,
            "notes": self.notes,
            "inspection_report": self.inspection_report,
            "evidence_file": self.evidence_file,
            "anomaly_score": round(self.detection_result.anomaly_score, 4) if self.detection_result else None,
            "risk_level": self.detection_result.risk_level if self.detection_result else None,
            "contributing_indicators": self.detection_result.contributing_indicators if self.detection_result else None,
            "detection_date": self.detection_result.detection_date.isoformat() if self.detection_result else None,
            "assigned_at": self.assigned_at.isoformat() if self.assigned_at else None,
            "closed_at": self.closed_at.isoformat() if self.closed_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class InvestigationUpdate(db.Model):
    __tablename__ = "investigation_updates"

    id = db.Column(db.Integer, primary_key=True)
    investigation_id = db.Column(
        db.Integer,
        db.ForeignKey("investigations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actor_user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    event_type = db.Column(db.String(40), nullable=False)
    previous_status = db.Column(db.String(30), nullable=True)
    status = db.Column(db.String(30), nullable=True)
    notes = db.Column(db.Text, nullable=True)
    inspection_report = db.Column(db.Text, nullable=True)
    evidence_file = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False, index=True)

    investigation = db.relationship("Investigation", back_populates="updates")
    actor = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "investigation_id": self.investigation_id,
            "actor_user_id": self.actor_user_id,
            "actor_name": self.actor.full_name if self.actor else "System",
            "event_type": self.event_type,
            "previous_status": self.previous_status,
            "status": self.status,
            "notes": self.notes,
            "inspection_report": self.inspection_report,
            "evidence_file": self.evidence_file,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Complaint(db.Model):
    __tablename__ = "complaints"

    id = db.Column(db.Integer, primary_key=True)
    ticket_number = db.Column(db.String(40), unique=True, nullable=False, index=True)
    consumer_db_id = db.Column(db.Integer, db.ForeignKey("consumers.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_officer_id = db.Column(db.Integer, db.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True)
    category = db.Column(db.String(60), nullable=False)
    subject = db.Column(db.String(160), nullable=False)
    description = db.Column(db.Text, nullable=False)
    status = db.Column(db.String(30), nullable=False, default="Open")  # Open, In Progress, Resolved, Closed
    admin_response = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    assigned_officer = db.relationship("Officer", foreign_keys=[assigned_officer_id])

    def to_dict(self):
        return {
            "id": self.id,
            "ticket_number": self.ticket_number,
            "consumer_db_id": self.consumer_db_id,
            "consumer_id": self.consumer.consumer_id if self.consumer else None,
            "consumer_name": self.consumer.full_name if self.consumer else None,
            "assigned_officer_id": self.assigned_officer_id,
            "assigned_officer_name": self.assigned_officer.full_name if self.assigned_officer else None,
            "category": self.category,
            "subject": self.subject,
            "description": self.description,
            "status": self.status,
            "admin_response": self.admin_response,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class Notification(db.Model):
    __tablename__ = "notifications"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(150), nullable=False)
    message = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(40), nullable=False, default="System")  # Detection, Assignment, Investigation, Billing, Complaint
    is_read = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "title": self.title,
            "message": self.message,
            "category": self.category,
            "is_read": self.is_read,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class DatasetImport(db.Model):
    __tablename__ = "dataset_imports"

    id = db.Column(db.Integer, primary_key=True)
    filename = db.Column(db.String(180), nullable=False)
    dataset_type = db.Column(db.String(40), nullable=False, default="synthetic")  # synthetic, sgcc, london, custom
    total_rows = db.Column(db.Integer, nullable=False, default=0)
    valid_rows = db.Column(db.Integer, nullable=False, default=0)
    duplicates_removed = db.Column(db.Integer, nullable=False, default=0)
    missing_values_handled = db.Column(db.Integer, nullable=False, default=0)
    error_count = db.Column(db.Integer, nullable=False, default=0)
    source_notes = db.Column(db.Text, nullable=True)
    uploaded_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "filename": self.filename,
            "dataset_type": self.dataset_type,
            "total_rows": self.total_rows,
            "valid_rows": self.valid_rows,
            "duplicates_removed": self.duplicates_removed,
            "missing_values_handled": self.missing_values_handled,
            "error_count": self.error_count,
            "source_notes": self.source_notes,
            "uploaded_by": self.uploaded_by,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class ActivityLog(db.Model):
    __tablename__ = "activity_logs"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_name = db.Column(db.String(120), nullable=False, default="System")
    action = db.Column(db.String(100), nullable=False)
    details = db.Column(db.Text, nullable=True)
    ip_address = db.Column(db.String(45), nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "actor_name": self.actor_name,
            "action": self.action,
            "details": self.details,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class PasswordResetToken(db.Model):
    __tablename__ = "password_reset_tokens"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = db.Column(db.String(128), unique=True, nullable=False, index=True)
    expires_at = db.Column(db.DateTime, nullable=False)
    used_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)


class EmailVerificationToken(db.Model):
    __tablename__ = "email_verification_tokens"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = db.Column(db.String(128), unique=True, nullable=False, index=True)
    expires_at = db.Column(db.DateTime, nullable=False)
    used_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)


class VirtualMeter(db.Model):
    __tablename__ = "virtual_meters"

    id = db.Column(db.Integer, primary_key=True)
    meter_id = db.Column(db.String(40), unique=True, nullable=False, index=True)
    consumer_db_id = db.Column(db.Integer, db.ForeignKey("consumers.id", ondelete="SET NULL"), nullable=True, index=True)
    consumer_id = db.Column(db.String(40), nullable=False, index=True)
    consumer_name = db.Column(db.String(120), nullable=False)
    connection_type = db.Column(db.String(30), nullable=False, default="Residential")
    sanctioned_load = db.Column(db.Float, nullable=False, default=5.0)
    baseline_kw = db.Column(db.Float, nullable=False, default=1.2)
    last_cumulative_kwh = db.Column(db.Float, nullable=False, default=1000.0)
    last_sequence = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String(20), nullable=False, default="Active")  # Active, Inactive
    is_simulated = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    readings = db.relationship("SimulatedMeterReading", backref="virtual_meter", lazy="dynamic", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "meter_id": self.meter_id,
            "consumer_db_id": self.consumer_db_id,
            "consumer_id": self.consumer_id,
            "consumer_name": self.consumer_name,
            "connection_type": self.connection_type,
            "sanctioned_load": self.sanctioned_load,
            "baseline_kw": round(self.baseline_kw, 3),
            "last_cumulative_kwh": round(self.last_cumulative_kwh, 4),
            "last_sequence": self.last_sequence,
            "status": self.status,
            "is_simulated": self.is_simulated,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class SimulatedMeterReading(db.Model):
    __tablename__ = "simulated_meter_readings"

    id = db.Column(db.Integer, primary_key=True)
    virtual_meter_db_id = db.Column(db.Integer, db.ForeignKey("virtual_meters.id", ondelete="CASCADE"), nullable=False, index=True)
    meter_id = db.Column(db.String(40), nullable=False, index=True)
    consumer_id = db.Column(db.String(40), nullable=False, index=True)
    sequence_number = db.Column(db.Integer, nullable=False)
    previous_reading = db.Column(db.Float, nullable=False)
    current_reading = db.Column(db.Float, nullable=False)
    units_consumed = db.Column(db.Float, nullable=False)
    power_kw = db.Column(db.Float, nullable=False)
    voltage = db.Column(db.Float, nullable=False, default=230.0)
    scenario = db.Column(db.String(20), nullable=False, default="normal")  # normal | anomaly
    meter_event_flag = db.Column(db.Integer, nullable=False, default=0)
    provenance = db.Column(db.String(20), nullable=False, default="SIMULATED")
    recorded_at = db.Column(db.DateTime, nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        db.UniqueConstraint("meter_id", "sequence_number", name="uq_sim_meter_seq"),
        db.UniqueConstraint("meter_id", "recorded_at", name="uq_sim_meter_ts"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "virtual_meter_db_id": self.virtual_meter_db_id,
            "meter_id": self.meter_id,
            "consumer_id": self.consumer_id,
            "sequence_number": self.sequence_number,
            "previous_reading": round(self.previous_reading, 4),
            "current_reading": round(self.current_reading, 4),
            "units_consumed": round(self.units_consumed, 4),
            "power_kw": round(self.power_kw, 3),
            "voltage": round(self.voltage, 1),
            "scenario": self.scenario,
            "meter_event_flag": self.meter_event_flag,
            "provenance": self.provenance,
            "recorded_at": self.recorded_at.isoformat() if self.recorded_at else None,
        }


class SimulatedAlert(db.Model):
    __tablename__ = "simulated_alerts"

    id = db.Column(db.Integer, primary_key=True)
    virtual_meter_db_id = db.Column(db.Integer, db.ForeignKey("virtual_meters.id", ondelete="CASCADE"), nullable=False, index=True)
    consumer_db_id = db.Column(db.Integer, db.ForeignKey("consumers.id", ondelete="SET NULL"), nullable=True, index=True)
    meter_id = db.Column(db.String(40), nullable=False, index=True)
    consumer_id = db.Column(db.String(40), nullable=False, index=True)
    window_end_sequence = db.Column(db.Integer, nullable=False)
    window_size = db.Column(db.Integer, nullable=False, default=5)
    model_used = db.Column(db.String(80), nullable=False)
    prediction = db.Column(db.String(30), nullable=False, default="Suspicious")
    risk_level = db.Column(db.String(20), nullable=False, default="Medium")
    anomaly_score = db.Column(db.Float, nullable=False)
    indicators = db.Column(db.Text, nullable=False)  # JSON list
    advisory_note = db.Column(
        db.String(255),
        nullable=False,
        default="Experimental simulated anomaly pattern — requires inspection, not confirmed electricity theft.",
    )
    provenance = db.Column(db.String(20), nullable=False, default="SIMULATED")
    detected_at = db.Column(db.DateTime, default=utcnow, nullable=False, index=True)

    __table_args__ = (
        db.UniqueConstraint("meter_id", "window_end_sequence", name="uq_sim_alert_meter_window"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "virtual_meter_db_id": self.virtual_meter_db_id,
            "consumer_db_id": self.consumer_db_id,
            "meter_id": self.meter_id,
            "consumer_id": self.consumer_id,
            "window_end_sequence": self.window_end_sequence,
            "window_size": self.window_size,
            "model_used": self.model_used,
            "prediction": self.prediction,
            "risk_level": self.risk_level,
            "anomaly_score": round(self.anomaly_score, 4),
            "indicators": self.indicators,
            "advisory_note": self.advisory_note,
            "provenance": self.provenance,
            "detected_at": self.detected_at.isoformat() if self.detected_at else None,
        }


DATA_CLASSIFICATIONS = (
    "REAL_APSPDCL_API",
    "REAL_AUTHORIZED_IMPORT",
    "SIMULATED",
    "SYNTHETIC",
    "TEST_FIXTURE",
)

SUPPORTED_TAMPER_CODES = {
    "REVERSE_ENERGY": "High",
    "COVER_OPEN": "Critical",
    "MAGNETIC_TAMPER": "Critical",
    "COMMUNICATION_FAILURE": "Medium",
    "NEUTRAL_DISTURBANCE": "High",
}


class HouseholdMeter(db.Model):
    __tablename__ = "household_meters"

    id = db.Column(db.Integer, primary_key=True)
    meter_id = db.Column(db.String(60), unique=True, nullable=False, index=True)
    consumer_db_id = db.Column(db.Integer, db.ForeignKey("consumers.id", ondelete="SET NULL"), nullable=True, index=True)
    owner_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    household_label = db.Column(db.String(120), nullable=False, default="Authorized Household")
    meter_type = db.Column(db.String(40), nullable=False, default="Single-Phase")
    data_source = db.Column(db.String(40), nullable=False, default="REAL_AUTHORIZED_IMPORT")
    last_communication_at = db.Column(db.DateTime, nullable=True)
    connection_status = db.Column(db.String(30), nullable=False, default="Not Connected")  # Connected, Disconnected, Not Connected
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    tamper_events = db.relationship("MeterTamperEvent", backref="meter", lazy="dynamic", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "meter_id": self.meter_id,
            "consumer_db_id": self.consumer_db_id,
            "owner_user_id": self.owner_user_id,
            "household_label": self.household_label,
            "meter_type": self.meter_type,
            "data_source": self.data_source,
            "last_communication_at": self.last_communication_at.isoformat() if self.last_communication_at else None,
            "connection_status": self.connection_status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class MeterTamperEvent(db.Model):
    __tablename__ = "meter_tamper_events"

    id = db.Column(db.Integer, primary_key=True)
    meter_db_id = db.Column(db.Integer, db.ForeignKey("household_meters.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    meter_id = db.Column(db.String(60), nullable=False, index=True)
    event_code = db.Column(db.String(50), nullable=False, index=True)
    severity = db.Column(db.String(20), nullable=False, default="High")
    data_source = db.Column(db.String(40), nullable=False, default="REAL_AUTHORIZED_IMPORT")
    raw_evidence = db.Column(db.Text, nullable=False)
    occurred_at = db.Column(db.DateTime, nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        db.UniqueConstraint("meter_id", "event_code", "occurred_at", "data_source", name="uq_tamper_meter_code_ts_src"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "meter_db_id": self.meter_db_id,
            "owner_user_id": self.owner_user_id,
            "meter_id": self.meter_id,
            "event_code": self.event_code,
            "severity": self.severity,
            "data_source": self.data_source,
            "raw_evidence": self.raw_evidence,
            "occurred_at": self.occurred_at.isoformat() if self.occurred_at else None,
        }


class HouseholdImportBatch(db.Model):
    __tablename__ = "household_import_batches"

    id = db.Column(db.Integer, primary_key=True)
    uploaded_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    filename = db.Column(db.String(180), nullable=False)
    data_source = db.Column(db.String(40), nullable=False, default="REAL_AUTHORIZED_IMPORT")
    total_rows = db.Column(db.Integer, nullable=False, default=0)
    valid_rows = db.Column(db.Integer, nullable=False, default=0)
    duplicate_rows = db.Column(db.Integer, nullable=False, default=0)
    invalid_rows = db.Column(db.Integer, nullable=False, default=0)
    missing_rows = db.Column(db.Integer, nullable=False, default=0)
    date_range_start = db.Column(db.String(40), nullable=True)
    date_range_end = db.Column(db.String(40), nullable=True)
    validation_report = db.Column(db.Text, nullable=True)  # JSON
    consent_confirmed = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    records = db.relationship("HouseholdMeterRecord", backref="batch", lazy="dynamic", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "uploaded_by": self.uploaded_by,
            "filename": self.filename,
            "data_source": self.data_source,
            "total_rows": self.total_rows,
            "valid_rows": self.valid_rows,
            "duplicate_rows": self.duplicate_rows,
            "invalid_rows": self.invalid_rows,
            "missing_rows": self.missing_rows,
            "date_range_start": self.date_range_start,
            "date_range_end": self.date_range_end,
            "validation_report": self.validation_report,
            "consent_confirmed": self.consent_confirmed,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class HouseholdMeterRecord(db.Model):
    __tablename__ = "household_meter_records"

    id = db.Column(db.Integer, primary_key=True)
    batch_id = db.Column(db.Integer, db.ForeignKey("household_import_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    meter_id = db.Column(db.String(60), nullable=False, index=True)
    recorded_at = db.Column(db.DateTime, nullable=False, index=True)
    units_kwh = db.Column(db.Float, nullable=False)
    data_source = db.Column(db.String(40), nullable=False, default="REAL_AUTHORIZED_IMPORT", index=True)
    is_abnormal_flag = db.Column(db.Boolean, nullable=False, default=False)
    source_metadata = db.Column(db.Text, nullable=True)  # JSON
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        db.UniqueConstraint("meter_id", "recorded_at", "data_source", name="uq_hh_meter_ts_src"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "batch_id": self.batch_id,
            "owner_user_id": self.owner_user_id,
            "meter_id": self.meter_id,
            "recorded_at": self.recorded_at.isoformat() if self.recorded_at else None,
            "units_kwh": round(self.units_kwh, 4),
            "data_source": self.data_source,
            "is_abnormal_flag": self.is_abnormal_flag,
            "source_metadata": self.source_metadata,
        }
