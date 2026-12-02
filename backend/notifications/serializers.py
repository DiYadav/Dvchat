from rest_framework import serializers
from .models import Notification
from accounts.models import Follow
from accounts.serializers import make_absolute_url


class NotificationSerializer(serializers.ModelSerializer):
    sender_id = serializers.ReadOnlyField(source="sender.id")
    sender_username = serializers.ReadOnlyField(source="sender.username")
    sender_profileimg = serializers.SerializerMethodField()
    post_id = serializers.ReadOnlyField(source="post.id")
    comment_id = serializers.ReadOnlyField(source="comment.id")
    is_follow_pending = serializers.SerializerMethodField()
    can_follow_back = serializers.SerializerMethodField()
    follow_back_status = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            "id",
            "sender_id",
            "sender_username",
            "sender_profileimg",
            "notification_type",
            "post_id",
            "comment_id",
            "text",
            "is_read",
            "created_at",
            "is_follow_pending",
            "can_follow_back",
            "follow_back_status",
        ]
        read_only_fields = [
            "id",
            "sender_id",
            "sender_username",
            "sender_profileimg",
            "notification_type",
            "post_id",
            "comment_id",
            "created_at",
            "is_follow_pending",
            "can_follow_back",
            "follow_back_status",
        ]

    def get_sender_profileimg(self, obj):
        request = self.context.get("request")
        if hasattr(obj.sender, "profile") and obj.sender.profile.profileimg:
            return make_absolute_url(request, obj.sender.profile.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")

    def get_is_follow_pending(self, obj):
        if obj.notification_type == "follow" and obj.text == "sent you a follow invitation.":
            return Follow.objects.filter(follower=obj.sender, following=obj.recipient, status="pending").exists()
        return False

    def get_can_follow_back(self, obj):
        if obj.notification_type == "follow" and obj.text != "accepted your follow invitation.":
            return not Follow.objects.filter(follower=obj.recipient, following=obj.sender).exists()
        return False

    def get_follow_back_status(self, obj):
        if obj.notification_type == "follow":
            rel = Follow.objects.filter(follower=obj.recipient, following=obj.sender).first()
            return rel.status if rel else "none"
        return "none"
