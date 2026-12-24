import smtplib
import ssl
from email.message import EmailMessage
from flask import current_app


def smtp_configuration_status() -> dict:
    cfg = current_app.config
    required = ("SMTP_HOST", "SMTP_USERNAME", "SMTP_PASSWORD", "SMTP_FROM_EMAIL")
    missing = [key for key in required if not str(cfg.get(key, "")).strip()]
    issues = []

    if not cfg.get("SMTP_USE_TLS"):
        issues.append("SMTP_USE_TLS must be true to protect SMTP credentials.")
    if cfg.get("SMTP_HOST", "").strip().lower() == "smtp.gmail.com" and cfg.get("SMTP_PORT") != 587:
        issues.append("SMTP_PORT must be 587 for Gmail SMTP.")

    return {
        "configured": not missing and not issues,
        "missing": missing,
        "issues": issues,
    }


def is_smtp_configured() -> bool:
    return smtp_configuration_status()["configured"]


def send_email(to_email: str, subject: str, html_body: str, text_body: str = "") -> tuple[bool, str | None]:
    """
    Send a real email via configured SMTP server.
    Never pretends an email was sent if SMTP is not configured or delivery fails.
    """
    cfg = current_app.config
    status = smtp_configuration_status()
    if not status["configured"]:
        details = []
        if status["missing"]:
            details.append(f"missing {', '.join(status['missing'])}")
        if status["issues"]:
            details.extend(status["issues"])
        return False, f"SMTP is not configured correctly in backend/.env ({'; '.join(details)})."

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = cfg["SMTP_FROM_EMAIL"]
    msg["To"] = to_email
    msg.set_content(text_body or subject)
    msg.add_alternative(html_body, subtype="html")

    try:
        host = cfg["SMTP_HOST"]
        port = cfg["SMTP_PORT"]

        with smtplib.SMTP(host, port, timeout=15) as server:
            server.ehlo()
            server.starttls(context=ssl.create_default_context())
            server.ehlo()
            server.login(cfg["SMTP_USERNAME"], cfg["SMTP_PASSWORD"])
            refused = server.send_message(msg)
        if refused:
            current_app.logger.warning("SMTP server refused %d recipient(s).", len(refused))
            return False, "SMTP server rejected the recipient address."
        return True, None
    except smtplib.SMTPAuthenticationError as exc:
        current_app.logger.warning("SMTP authentication failed (code %s).", exc.smtp_code)
        return False, "Gmail SMTP authentication failed. Verify SMTP_USERNAME and the Gmail App Password."
    except smtplib.SMTPRecipientsRefused:
        return False, "SMTP server rejected the recipient address."
    except (smtplib.SMTPException, OSError, ValueError) as exc:
        current_app.logger.error("SMTP delivery failed (%s).", type(exc).__name__)
        return False, "SMTP delivery failed. Check the Gmail SMTP settings and App Password."
