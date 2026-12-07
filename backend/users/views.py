import base64
from datetime import timedelta
import io
import secrets
import numpy as np
from PIL import Image
import face_recognition
from django.conf import settings
from django.contrib.auth import get_user_model, logout
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.files.base import ContentFile
from django.core.validators import validate_email
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from accounts.models import Profile, touch_user_activity
from .models import PasswordResetOTP
from .serializers import LoginSerializer
from .utils import normalize_phone_number, send_email_otp, send_sms_otp

User = get_user_model()


class LoginAPIView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        if serializer.is_valid():
            val_data = serializer.validated_data
            user_obj = User.objects.filter(id=val_data["user"]["id"]).first()
            touch_user_activity(user_obj)
            return Response(
                {
                    "status": "success",
                    "message": "Login successful",
                    "access": val_data["access"],
                    "refresh": val_data["refresh"],
                    "user": val_data["user"],
                    "data": val_data,
                },
                status=status.HTTP_200_OK,
            )
        return Response(
            {
                "status": "error",
                "errors": serializer.errors,
            },
            status=status.HTTP_400_BAD_REQUEST,
        )


@method_decorator(csrf_exempt, name="dispatch")
class RegisterAPIView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        username = request.data.get("username")
        email = request.data.get("email")
        phone_raw = request.data.get("phone_number")
        password1 = request.data.get("password1")
        password2 = request.data.get("password2")
        face_image_data = request.data.get("face_image")

        if not all([username, email, password1, password2]):
            return Response(
                {
                    "status": "error",
                    "message": "Username, email, and both password fields are required.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if password1 != password2:
            return Response(
                {"status": "error", "message": "Passwords do not match."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(username=username).exists():
            return Response(
                {"status": "error", "message": "Username already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(email__iexact=email.strip()).exists():
            return Response(
                {"status": "error", "message": "Email already registered."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            phone_number = normalize_phone_number(phone_raw)
        except ValueError as e:
            return Response(
                {"status": "error", "message": str(e)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if phone_number and Profile.objects.filter(phone_number=phone_number).exists():
            return Response(
                {"status": "error", "message": "Phone number is already registered."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = None
        try:
            user = User.objects.create_user(username=username, email=email.strip(), password=password1)
            profile_data = {
                "user": user,
                "is_face_login_enabled": False,
                "phone_number": phone_number,
            }

            # Face capture during registration is optional
            if face_image_data:
                if "," in face_image_data:
                    image_string = face_image_data.split(",", 1)[1]
                else:
                    image_string = face_image_data

                decoded_image = base64.b64decode(image_string)
                pil_image = Image.open(io.BytesIO(decoded_image)).convert("RGB")
                np_image = np.array(pil_image)

                encodings = face_recognition.face_encodings(np_image)
                if len(encodings) == 0:
                    user.delete()
                    return Response(
                        {
                            "status": "error",
                            "message": "No face detected in the captured image. Please try again with clear lighting.",
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                encoding_bytes = encodings[0].astype(np.float64).tobytes()
                face_image = ContentFile(decoded_image, name=f"{username}_face.jpg")
                profile_data["face_image"] = face_image
                profile_data["face_encoding"] = encoding_bytes
                profile_data["is_face_login_enabled"] = True

            Profile.objects.create(**profile_data)

            return Response(
                {
                    "status": "success",
                    "message": "Registration successful. You can now log in.",
                    "face_login_enabled": profile_data["is_face_login_enabled"],
                },
                status=status.HTTP_201_CREATED,
            )
        except Exception as e:
            if user and user.pk:
                user.delete()
            return Response(
                {"status": "error", "message": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class FaceLoginAPIView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        username = request.data.get("username")
        face_image_data = request.data.get("face_image")

        if not username or not face_image_data:
            return Response(
                {
                    "status": "error",
                    "message": "Username and face image are required for face login.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            user = User.objects.get(username=username)
            profile = Profile.objects.get(user=user)

            if not profile.is_face_login_enabled or not profile.face_encoding:
                return Response(
                    {
                        "status": "error",
                        "message": "Face login is not enabled for this account. Please log in with your password.",
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

            if "," in face_image_data:
                image_data = face_image_data.split(",", 1)[1]
            else:
                image_data = face_image_data

            decoded_image = base64.b64decode(image_data)
            pil_image = Image.open(io.BytesIO(decoded_image)).convert("RGB")
            np_image = np.array(pil_image)

            encodings = face_recognition.face_encodings(np_image)
            if not encodings:
                return Response(
                    {
                        "status": "error",
                        "message": "No face detected in webcam stream. Please position your face clearly in the frame.",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            input_encoding = encodings[0]
            stored_encoding = np.frombuffer(profile.face_encoding, dtype=np.float64)

            matches = face_recognition.compare_faces([stored_encoding], input_encoding, tolerance=0.45)
            if not matches[0]:
                return Response(
                    {
                        "status": "error",
                        "message": "Face not recognized. Verification failed.",
                    },
                    status=status.HTTP_401_UNAUTHORIZED,
                )

            # Issue JWT tokens on successful facial recognition match
            touch_user_activity(user)
            refresh = RefreshToken.for_user(user)
            access_token = refresh.access_token

            return Response(
                {
                    "status": "success",
                    "message": f"Welcome back, {user.username}!",
                    "username": user.username,
                    "access": str(access_token),
                    "refresh": str(refresh),
                    "user": {
                        "id": user.id,
                        "username": user.username,
                        "email": user.email,
                    },
                    "data": {
                        "access": str(access_token),
                        "refresh": str(refresh),
                        "username": user.username,
                    },
                },
                status=status.HTTP_200_OK,
            )

        except User.DoesNotExist:
            return Response(
                {"status": "error", "message": "User not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        except Profile.DoesNotExist:
            return Response(
                {"status": "error", "message": "Profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        except Exception as e:
            return Response(
                {"status": "error", "message": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class LogoutAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get("refresh_token") or request.data.get("refresh")
        if refresh_token:
            try:
                token = RefreshToken(refresh_token)
                token.blacklist()
            except Exception:
                pass

        touch_user_activity(request.user, offset_seconds=-65)
        logout(request)
        return Response(
            {"status": "success", "message": "Logged out successfully."},
            status=status.HTTP_200_OK,
        )


def _find_user_for_recovery(method: str, identifier: str):
    """Finds user & canonical target string for email or phone recovery."""
    if method == "email":
        email = identifier.strip()
        validate_email(email)
        user = User.objects.filter(email__iexact=email).first()
        return user, email.lower()

    normalized = normalize_phone_number(identifier)
    if not normalized:
        raise ValueError("Phone number is required.")
    profile = Profile.objects.select_related("user").filter(phone_number=normalized).first()
    if not profile and not normalized.startswith("+") and len(normalized) == 10:
        matches = Profile.objects.select_related("user").filter(phone_number__endswith=normalized)
        if matches.count() == 1:
            profile = matches.first()
    canonical = profile.phone_number if profile else normalized
    return (profile.user if profile else None), canonical


class ForgotPasswordRequestAPIView(APIView):
    """
    Step 1: Request a 6-digit password reset OTP via Email or Phone Number.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        raw_identifier = (request.data.get("identifier") or request.data.get("email") or request.data.get("phone_number") or "").strip()
        method = (request.data.get("method") or "").strip().lower()

        if not raw_identifier:
            return Response(
                {"status": "error", "message": "Please enter your registered email address or phone number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if method not in ("email", "phone"):
            method = "email" if "@" in raw_identifier else "phone"

        try:
            user, target = _find_user_for_recovery(method, raw_identifier)
        except (DjangoValidationError, ValueError) as e:
            msg = e.messages[0] if hasattr(e, "messages") and e.messages else str(e)
            return Response({"status": "error", "message": msg}, status=status.HTTP_400_BAD_REQUEST)

        generic_msg = (
            "If an account matches that email address, a 6-digit verification code has been sent."
            if method == "email"
            else "If an account matches that phone number, a 6-digit verification code has been sent."
        )

        if not user:
            if settings.DEBUG:
                not_found_msg = (
                    "No account found with that email address."
                    if method == "email"
                    else "No account found with that phone number. Make sure it is saved in Settings or Registration."
                )
                return Response(
                    {"status": "error", "message": not_found_msg},
                    status=status.HTTP_404_NOT_FOUND,
                )
            return Response({"status": "success", "message": generic_msg, "method": method}, status=status.HTTP_200_OK)

        # Invalidate previous unused OTPs for this user & channel
        PasswordResetOTP.objects.filter(user=user, channel=method, is_used=False).update(is_used=True)

        otp = f"{secrets.randbelow(900000) + 100000}"
        PasswordResetOTP.objects.create(
            user=user,
            channel=method,
            target=target,
            otp_hash=make_password(otp),
            expires_at=timezone.now() + timedelta(minutes=10),
        )

        try:
            if method == "email":
                delivered_externally = send_email_otp(user.email, otp, user.username)
            else:
                delivered_externally = send_sms_otp(target, otp, user.username)
        except Exception as exc:
            return Response(
                {"status": "error", "message": f"Unable to send verification code: {exc}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        payload = {
            "status": "success",
            "message": generic_msg,
            "method": method,
            "delivery_mode": ("smtp" if method == "email" else "sms") if delivered_externally else "console",
        }
        # Only expose dev_otp in DEBUG console mode when no external SMTP/SMS provider is configured
        if settings.DEBUG and not delivered_externally:
            payload["dev_otp"] = otp

        return Response(payload, status=status.HTTP_200_OK)


class VerifyResetOTPAPIView(APIView):
    """
    Step 2: Verify the 6-digit OTP and issue a short-lived reset_token.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        raw_identifier = (request.data.get("identifier") or "").strip()
        otp = (request.data.get("otp") or "").strip()
        method = (request.data.get("method") or "").strip().lower()

        if not raw_identifier or not otp:
            return Response(
                {"status": "error", "message": "Identifier and 6-digit verification code are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if method not in ("email", "phone"):
            method = "email" if "@" in raw_identifier else "phone"

        try:
            user, target = _find_user_for_recovery(method, raw_identifier)
        except (DjangoValidationError, ValueError):
            user, target = None, raw_identifier

        if not user:
            return Response(
                {"status": "error", "message": "Invalid or expired verification code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        record = (
            PasswordResetOTP.objects.filter(
                user=user,
                channel=method,
                target=target,
                is_used=False,
                expires_at__gt=timezone.now(),
            )
            .order_by("-created_at")
            .first()
        )

        if not record:
            return Response(
                {"status": "error", "message": "Verification code is invalid or has expired."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if record.attempts >= 5:
            record.is_used = True
            record.save(update_fields=["is_used"])
            return Response(
                {"status": "error", "message": "Too many incorrect attempts. Please request a new code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not check_password(otp, record.otp_hash):
            record.attempts += 1
            record.save(update_fields=["attempts"])
            remaining = max(0, 5 - record.attempts)
            return Response(
                {
                    "status": "error",
                    "message": f"Incorrect verification code. {remaining} attempt(s) left.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        reset_token = secrets.token_urlsafe(32)
        record.is_verified = True
        record.reset_token = reset_token
        record.save(update_fields=["is_verified", "reset_token"])

        return Response(
            {
                "status": "success",
                "message": "Code verified. You can now set a new password.",
                "data": {
                    "reset_token": reset_token,
                    "username": user.username,
                },
            },
            status=status.HTTP_200_OK,
        )


class ResetPasswordConfirmAPIView(APIView):
    """
    Step 3: Reset the user's password using the verified reset_token.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        reset_token = (request.data.get("reset_token") or "").strip()
        new_password = request.data.get("new_password") or ""
        confirm_password = request.data.get("confirm_password") or ""

        if not reset_token or not new_password or not confirm_password:
            return Response(
                {"status": "error", "message": "Reset token and both password fields are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if new_password != confirm_password:
            return Response(
                {"status": "error", "message": "Passwords do not match."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        record = PasswordResetOTP.objects.select_related("user").filter(
            reset_token=reset_token,
            is_verified=True,
            is_used=False,
            expires_at__gt=timezone.now(),
        ).first()

        if not record:
            return Response(
                {"status": "error", "message": "Reset session is invalid or has expired. Please start again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = record.user
        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as e:
            return Response(
                {"status": "error", "message": " ".join(e.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.save()

        PasswordResetOTP.objects.filter(user=user, is_used=False).update(is_used=True)

        return Response(
            {
                "status": "success",
                "message": "Password reset successfully. You can now log in.",
            },
            status=status.HTTP_200_OK,
        )