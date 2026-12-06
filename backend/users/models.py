from django.contrib.auth import get_user_model
from django.db import models

User = get_user_model()


class PasswordResetOTP(models.Model):
    CHANNEL_CHOICES = (
        ("email", "Email"),
        ("phone", "Phone"),
    )

    user = models.ForeignKey(User, related_name="password_reset_otps", on_delete=models.CASCADE)
    channel = models.CharField(max_length=10, choices=CHANNEL_CHOICES)
    target = models.CharField(max_length=255)
    otp_hash = models.CharField(max_length=128)
    reset_token = models.CharField(max_length=64, blank=True, null=True, db_index=True)
    is_verified = models.BooleanField(default=False)
    is_used = models.BooleanField(default=False)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"OTP({self.channel}:{self.target}) for {self.user.username}"
