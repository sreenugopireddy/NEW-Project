import io
from datetime import datetime, timezone
import pandas as pd
from flask import Blueprint, request, jsonify, send_file
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet
from sqlalchemy import func
from app.extensions import db
from app.models import (
    Consumer,
    MeterReading,
    Bill,
    DetectionResult,
    Investigation,
    Complaint,
    ActivityLog,
)
from app.utils.auth_utils import role_required, get_current_user

reports_bp = Blueprint("reports", __name__)


@reports_bp.route("/dashboard-stats", methods=["GET"])
@role_required("admin", "officer", "consumer")
def dashboard_stats():
    current_user = get_current_user()

    if current_user.role == "consumer":
        consumer = current_user.consumer_profile
        if not consumer:
            return jsonify({"kpis": {}, "monthly_usage": []}), 200
        readings = (
            MeterReading.query.filter_by(consumer_db_id=consumer.id)
            .order_by(MeterReading.reading_date.asc())
            .all()
        )
        bills = Bill.query.filter_by(consumer_db_id=consumer.id).all()
        total_units = round(sum(r.units_consumed for r in readings), 2)
        total_billed = round(sum(b.total_amount for b in bills), 2)
        unpaid_bills = sum(1 for b in bills if b.payment_status != "Paid")
        open_complaints = Complaint.query.filter_by(consumer_db_id=consumer.id).filter(Complaint.status != "Closed").count()
        monthly_usage = [
            {
                "month": r.reading_date.strftime("%Y-%m"),
                "units": r.units_consumed,
                "billing": r.billing_amount,
            }
            for r in readings
        ]
        return jsonify({
            "kpis": {
                "total_units": total_units,
                "total_billed": total_billed,
                "unpaid_bills": unpaid_bills,
                "open_complaints": open_complaints,
            },
            "monthly_usage": monthly_usage,
        }), 200

    # Admin & Officer dashboard stats from real DB records
    total_consumers = Consumer.query.count()
    total_units = round(db.session.query(func.coalesce(func.sum(MeterReading.units_consumed), 0.0)).scalar(), 2)
    total_billing = round(db.session.query(func.coalesce(func.sum(Bill.total_amount), 0.0)).scalar(), 2)

    normal_cases = DetectionResult.query.filter_by(prediction="Normal").count()
    suspicious_cases = DetectionResult.query.filter_by(prediction="Suspicious").count()
    pending_investigations = Investigation.query.filter(Investigation.status.in_(["Pending", "Assigned", "Under Investigation"])).count()

    # Monthly consumption aggregation
    monthly_rows = (
        db.session.query(
            func.strftime("%Y-%m", MeterReading.reading_date).label("month"),
            func.sum(MeterReading.units_consumed).label("units"),
        )
        .group_by("month")
        .order_by("month")
        .all()
    )
    monthly_consumption = [{"month": m.month, "units": round(float(m.units), 2)} for m in monthly_rows]

    # Monthly suspicious alerts
    alert_rows = (
        db.session.query(
            func.strftime("%Y-%m", DetectionResult.detection_date).label("month"),
            func.count(DetectionResult.id).label("alerts"),
        )
        .filter(DetectionResult.prediction == "Suspicious")
        .group_by("month")
        .order_by("month")
        .all()
    )
    monthly_alerts = [{"month": a.month, "alerts": int(a.alerts)} for a in alert_rows]

    recent_activities = [a.to_dict() for a in ActivityLog.query.order_by(ActivityLog.created_at.desc()).limit(8).all()]
    recent_detections = [d.to_dict() for d in DetectionResult.query.order_by(DetectionResult.detection_date.desc()).limit(6).all()]
    pending_cases = [i.to_dict() for i in Investigation.query.filter(Investigation.status != "Closed").order_by(Investigation.created_at.desc()).limit(6).all()]
    recent_complaints = [c.to_dict() for c in Complaint.query.order_by(Complaint.created_at.desc()).limit(6).all()]

    return jsonify({
        "kpis": {
            "total_consumers": total_consumers,
            "total_units": total_units,
            "normal_consumers": normal_cases,
            "suspicious_cases": suspicious_cases,
            "pending_investigations": pending_investigations,
            "total_billing_amount": total_billing,
        },
        "monthly_consumption": monthly_consumption,
        "monthly_alerts": monthly_alerts,
        "classification_split": [
            {"name": "Normal", "value": normal_cases},
            {"name": "Suspicious", "value": suspicious_cases},
        ],
        "recent_activities": recent_activities,
        "recent_detections": recent_detections,
        "pending_cases": pending_cases,
        "recent_complaints": recent_complaints,
    }), 200


@reports_bp.route("/export", methods=["GET"])
@role_required("admin", "officer")
def export_report():
    report_type = (request.args.get("type") or "suspicious").strip()
    fmt = (request.args.get("format") or "csv").strip().lower()
    consumer_id = (request.args.get("consumer_id") or "").strip()

    rows = []
    title = "SmartGrid AI Report"

    if report_type == "usage":
        title = "Consumer-wise Electricity Usage Report"
        query = MeterReading.query
        if consumer_id:
            c = Consumer.query.filter_by(consumer_id=consumer_id).first()
            if c:
                query = query.filter(MeterReading.consumer_db_id == c.id)
        for r in query.order_by(MeterReading.reading_date.desc()).limit(300).all():
            rows.append({
                "Consumer ID": r.consumer.consumer_id if r.consumer else "",
                "Meter No": r.meter_number,
                "Date": r.reading_date.isoformat(),
                "Units (kWh)": r.units_consumed,
                "Billing (INR)": r.billing_amount,
            })
    elif report_type == "investigations":
        title = "Suspicious Usage Investigation Report"
        for i in Investigation.query.order_by(Investigation.created_at.desc()).all():
            rows.append({
                "Case No": i.case_number,
                "Consumer ID": i.consumer.consumer_id if i.consumer else "",
                "Officer": i.officer.full_name if i.officer else "Unassigned",
                "Status": i.status,
                "Priority": i.priority,
            })
    elif report_type == "billing":
        title = "Demonstration Billing Report"
        for b in Bill.query.order_by(Bill.created_at.desc()).limit(300).all():
            rows.append({
                "Bill No": b.bill_number,
                "Consumer ID": b.consumer.consumer_id if b.consumer else "",
                "Month": b.billing_month,
                "Units": b.units_consumed,
                "Total (INR)": b.total_amount,
                "Status": b.payment_status,
            })
    else:
        title = "Suspicious Usage Detection Report"
        for d in DetectionResult.query.filter_by(prediction="Suspicious").order_by(DetectionResult.detection_date.desc()).all():
            rows.append({
                "Consumer ID": d.consumer.consumer_id if d.consumer else "",
                "Model": d.model_used,
                "Risk Level": d.risk_level,
                "Anomaly Score": round(d.anomaly_score, 4),
                "Date": d.detection_date.strftime("%Y-%m-%d"),
            })

    if fmt == "pdf":
        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=A4)
        styles = getSampleStyleSheet()
        elements = [
            Paragraph(f"<b>{title}</b>", styles["Title"]),
            Paragraph(f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}", styles["Normal"]),
            Spacer(1, 14),
        ]
        if rows:
            headers = list(rows[0].keys())
            table_data = [headers] + [[str(r[h]) for h in headers] for r in rows[:60]]
            t = Table(table_data, repeatRows=1)
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0a1628")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]))
            elements.append(t)
        else:
            elements.append(Paragraph("No records found for this report.", styles["Normal"]))
        doc.build(elements)
        buf.seek(0)
        return send_file(buf, mimetype="application/pdf", as_attachment=True, download_name=f"{report_type}_report.pdf")

    df = pd.DataFrame(rows)
    csv_buf = io.BytesIO(df.to_csv(index=False).encode("utf-8"))
    return send_file(csv_buf, mimetype="text/csv", as_attachment=True, download_name=f"{report_type}_report.csv")
