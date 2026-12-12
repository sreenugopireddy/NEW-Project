import io
from datetime import date, timedelta
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet
from app.extensions import db
from app.models import Bill, Consumer, MeterReading
from app.utils.audit import create_notification

TARIFF_RATES = {
    "Residential": {"rate": 6.50, "fixed": 60.0, "tax_pct": 0.05},
    "Commercial": {"rate": 9.25, "fixed": 150.0, "tax_pct": 0.08},
    "Industrial": {"rate": 11.00, "fixed": 350.0, "tax_pct": 0.10},
}


def calculate_bill_amount(units_consumed: float, connection_type: str = "Residential") -> dict:
    tariff = TARIFF_RATES.get(connection_type, TARIFF_RATES["Residential"])
    energy_charge = max(0.0, units_consumed) * tariff["rate"]
    fixed_charge = tariff["fixed"]
    subtotal = energy_charge + fixed_charge
    tax_amount = round(subtotal * tariff["tax_pct"], 2)
    total_amount = round(subtotal + tax_amount, 2)
    return {
        "rate_per_unit": tariff["rate"],
        "fixed_charge": fixed_charge,
        "tax_amount": tax_amount,
        "total_amount": total_amount,
    }


def generate_bill_for_reading(consumer: Consumer, reading: MeterReading) -> Bill:
    calc = calculate_bill_amount(reading.units_consumed, consumer.connection_type)
    billing_month = reading.reading_date.strftime("%Y-%m")
    bill_num = f"BILL-{consumer.consumer_id}-{billing_month}-{reading.id}"

    existing = Bill.query.filter_by(bill_number=bill_num).first()
    if existing:
        existing.units_consumed = reading.units_consumed
        existing.rate_per_unit = calc["rate_per_unit"]
        existing.fixed_charge = calc["fixed_charge"]
        existing.tax_amount = calc["tax_amount"]
        existing.total_amount = calc["total_amount"]
        return existing

    bill = Bill(
        bill_number=bill_num,
        consumer_db_id=consumer.id,
        reading_id=reading.id,
        billing_month=billing_month,
        units_consumed=reading.units_consumed,
        rate_per_unit=calc["rate_per_unit"],
        fixed_charge=calc["fixed_charge"],
        tax_amount=calc["tax_amount"],
        total_amount=calc["total_amount"],
        due_date=reading.reading_date + timedelta(days=15),
        payment_status="Unpaid",
        is_demo_billing=True,
    )
    db.session.add(bill)
    reading.billing_amount = calc["total_amount"]

    if consumer.user_id:
        create_notification(
            consumer.user_id,
            "New Electricity Bill Generated",
            f"Demo bill {bill_num} for {billing_month} (₹{calc['total_amount']:.2f}) is available.",
            "Billing",
        )
    return bill


def generate_bill_pdf(bill: Bill, consumer: Consumer) -> io.BytesIO:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=40, leftMargin=40, topMargin=40, bottomMargin=40)
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph("<b>SmartGrid AI — Demonstration Electricity Bill</b>", styles["Title"]))
    elements.append(Paragraph("<i>Note: Simulated demonstration billing record. Not an official utility invoice.</i>", styles["Normal"]))
    elements.append(Spacer(1, 16))

    info_data = [
        ["Bill Number:", bill.bill_number, "Billing Month:", bill.billing_month],
        ["Consumer ID:", consumer.consumer_id, "Meter Number:", consumer.meter_number],
        ["Consumer Name:", consumer.full_name, "Connection Type:", consumer.connection_type],
        ["Address:", consumer.address, "Due Date:", bill.due_date.isoformat()],
        ["Payment Status:", bill.payment_status, "Sanctioned Load:", f"{consumer.sanctioned_load} kW"],
    ]
    info_table = Table(info_data, colWidths=[105, 155, 105, 145])
    info_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
        ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#f1f5f9")),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    elements.append(info_table)
    elements.append(Spacer(1, 20))

    energy_charge = round(bill.units_consumed * bill.rate_per_unit, 2)
    charges_data = [
        ["Description", "Details", "Amount (INR)"],
        ["Energy Charges", f"{bill.units_consumed:.2f} kWh @ ₹{bill.rate_per_unit:.2f}/kWh", f"₹{energy_charge:.2f}"],
        ["Fixed Meter Charge", f"{consumer.connection_type} Tariff", f"₹{bill.fixed_charge:.2f}"],
        ["Electricity Duty / Tax", "Applicable Demo Tax", f"₹{bill.tax_amount:.2f}"],
        ["Total Payable Amount", "", f"₹{bill.total_amount:.2f}"],
    ]
    charges_table = Table(charges_data, colWidths=[200, 190, 120])
    charges_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0a1628")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#e0f2fe")),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
        ("ALIGN", (2, 0), (2, -1), "RIGHT"),
        ("PADDING", (0, 0), (-1, -1), 8),
    ]))
    elements.append(charges_table)
    elements.append(Spacer(1, 24))
    elements.append(Paragraph("Generated by SmartGrid AI — Making Electricity Monitoring Smarter, Safer & More Efficient.", styles["Normal"]))

    doc.build(elements)
    buffer.seek(0)
    return buffer
