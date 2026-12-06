import base64
import os
import re
import urllib.parse
import urllib.request
from django.conf import settings
from django.core.mail import send_mail


def normalize_phone_number(raw: str | None) -> str | None:
    """Normalizes a phone string into optional '+' + 7-15 digits, or None if blank."""
    if not raw:
        return None
    cleaned = re.sub(r"[\s\-\(\)\.]+", "", raw.strip())
    if not cleaned:
        return None
    if not re.fullmatch(r"\+?\d{7,15}", cleaned):
        raise ValueError("Enter a valid phone number (7 to 15 digits, optional leading +).")
    return cleaned


def send_email_otp(email: str, otp: str, username: str) -> bool:
    """Sends a 6-digit password reset OTP email. Returns True if real SMTP is configured."""
    subject = "DVChat Password Reset Verification Code"
    message = (
        f"Hi @{username},\n\n"
        f"Your DVChat password reset verification code is: {otp}\n\n"
        f"This code expires in 10 minutes. If you did not request a password reset, "
        f"you can safely ignore this email.\n\n"
        f"— DVChat Security"
    )
    send_mail(
        subject=subject,
        message=message,
        from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@dvchat.local"),
        recipient_list=[email],
        fail_silently=False,
    )
    return bool(getattr(settings, "EMAIL_HOST", "") and getattr(settings, "EMAIL_HOST_USER", ""))


def send_sms_otp(phone_number: str, otp: str, username: str) -> bool:
    """
    Sends a 6-digit password reset OTP via Twilio when configured in .env,
    otherwise logs to the server console for local development.
    Returns True if an external SMS gateway was used.
    """
    sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    from_number = os.getenv("TWILIO_FROM_NUMBER", "").strip()

    body = f"DVChat: Hi @{username}, your password reset code is {otp}. Valid for 10 minutes."

    if sid and token and from_number:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        data = urllib.parse.urlencode(
            {"To": phone_number, "From": from_number, "Body": body}
        ).encode("utf-8")
        auth = base64.b64encode(f"{sid}:{token}".encode("utf-8")).decode("ascii")
        req = urllib.request.Request(
            url,
            data=data,
            headers={
                "Authorization": f"Basic {auth}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            if resp.status >= 400:
                raise RuntimeError(f"SMS gateway failed with status {resp.status}")
        return True

    print(f"[DVChat SMS OTP] To: {phone_number} | User: @{username} | Code: {otp} (expires in 10 min)")
    return False
