import re
from datetime import timedelta
from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from accounts.models import Profile
from .models import PasswordResetOTP

User = get_user_model()


class ForgotPasswordFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="recover_user",
            email="recover@example.com",
            password="OldStrongPassword1!",
        )
        Profile.objects.create(user=self.user, phone_number="+919876543210")

    def test_forgot_password_via_email_otp(self):
        # 1. Request OTP via email
        req_res = self.client.post(
            "/api/users/forgot-password/request/",
            {"method": "email", "identifier": "recover@example.com"},
            format="json",
        )
        self.assertEqual(req_res.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        match = re.search(r"(\d{6})", mail.outbox[0].body)
        self.assertIsNotNone(match)
        otp = match.group(1)

        # 2. Wrong OTP decrements remaining attempts
        bad_verify = self.client.post(
            "/api/users/forgot-password/verify-otp/",
            {"method": "email", "identifier": "recover@example.com", "otp": "000000"},
            format="json",
        )
        self.assertEqual(bad_verify.status_code, 400)

        # 3. Correct OTP issues reset_token
        ok_verify = self.client.post(
            "/api/users/forgot-password/verify-otp/",
            {"method": "email", "identifier": "recover@example.com", "otp": otp},
            format="json",
        )
        self.assertEqual(ok_verify.status_code, 200)
        reset_token = ok_verify.json()["data"]["reset_token"]

        # 4. Reset password
        reset_res = self.client.post(
            "/api/users/forgot-password/reset/",
            {
                "reset_token": reset_token,
                "new_password": "NewStrongPassword2!",
                "confirm_password": "NewStrongPassword2!",
            },
            format="json",
        )
        self.assertEqual(reset_res.status_code, 200)

        # 5. Reusing token fails; logging in with new password succeeds
        reuse_res = self.client.post(
            "/api/users/forgot-password/reset/",
            {
                "reset_token": reset_token,
                "new_password": "AnotherPassword3!",
                "confirm_password": "AnotherPassword3!",
            },
            format="json",
        )
        self.assertEqual(reuse_res.status_code, 400)

        login_res = self.client.post(
            "/api/users/password-login/",
            {"username": "recover_user", "password": "NewStrongPassword2!"},
            format="json",
        )
        self.assertEqual(login_res.status_code, 200)

    def test_forgot_password_via_phone_number(self):
        # Request using 10-digit local suffix (should match +919876543210)
        from unittest.mock import patch

        captured = {}

        def fake_sms(phone, otp, username):
            captured["phone"] = phone
            captured["otp"] = otp
            return False

        with patch("users.views.send_sms_otp", side_effect=fake_sms):
            req_res = self.client.post(
                "/api/users/forgot-password/request/",
                {"method": "phone", "identifier": "9876543210"},
                format="json",
            )

        self.assertEqual(req_res.status_code, 200)
        self.assertEqual(captured["phone"], "+919876543210")

        verify_res = self.client.post(
            "/api/users/forgot-password/verify-otp/",
            {"method": "phone", "identifier": "9876543210", "otp": captured["otp"]},
            format="json",
        )
        self.assertEqual(verify_res.status_code, 200)
        token = verify_res.json()["data"]["reset_token"]

        reset_res = self.client.post(
            "/api/users/forgot-password/reset/",
            {
                "reset_token": token,
                "new_password": "PhoneRecoveredPass9!",
                "confirm_password": "PhoneRecoveredPass9!",
            },
            format="json",
        )
        self.assertEqual(reset_res.status_code, 200)

        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("PhoneRecoveredPass9!"))

    def test_expired_otp_is_rejected(self):
        self.client.post(
            "/api/users/forgot-password/request/",
            {"method": "email", "identifier": "recover@example.com"},
            format="json",
        )
        otp = re.search(r"(\d{6})", mail.outbox[-1].body).group(1)
        PasswordResetOTP.objects.filter(user=self.user).update(
            expires_at=timezone.now() - timedelta(minutes=1)
        )

        res = self.client.post(
            "/api/users/forgot-password/verify-otp/",
            {"method": "email", "identifier": "recover@example.com", "otp": otp},
            format="json",
        )
        self.assertEqual(res.status_code, 400)
