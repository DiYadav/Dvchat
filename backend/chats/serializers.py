import re
from django.utils import timezone
from rest_framework import serializers
from django.contrib.auth.models import User
from .models import Conversation, Message
from accounts.models import Post
from accounts.serializers import make_absolute_url


def _extract_legacy_post_id(text):
    if not text:
        return None
    m = re.search(r"/profile/[^/\s\n]+/post/(\d+)", text)
    if m:
        return int(m.group(1))
    m2 = re.search(r"/profile/[^?\s\n]+\?post=(\d+)", text)
    if m2:
        return int(m2.group(1))
    return None


class MessageSerializer(serializers.ModelSerializer):
    sender_id = serializers.ReadOnlyField(source="sender.id")
    sender_username = serializers.ReadOnlyField(source="sender.username")
    sender_profileimg = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    shared_post = serializers.SerializerMethodField()
    is_delivered = serializers.SerializerMethodField()
    is_me = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = [
            "id",
            "conversation_id",
            "sender_id",
            "sender_username",
            "sender_profileimg",
            "text",
            "image",
            "shared_post",
            "is_delivered",
            "is_read",
            "is_me",
            "timestamp",
        ]
        read_only_fields = [
            "id",
            "conversation_id",
            "sender_id",
            "sender_username",
            "sender_profileimg",
            "image",
            "shared_post",
            "is_delivered",
            "is_read",
            "is_me",
            "timestamp",
        ]

    def get_sender_profileimg(self, obj):
        request = self.context.get("request")
        if hasattr(obj.sender, "profile") and obj.sender.profile.profileimg:
            return make_absolute_url(request, obj.sender.profile.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")

    def get_image(self, obj):
        request = self.context.get("request")
        if obj.image:
            return make_absolute_url(request, obj.image.url)
        return None

    def get_shared_post(self, obj):
        request = self.context.get("request")
        post = obj.shared_post
        if post is None:
            legacy_id = _extract_legacy_post_id(obj.text)
            if legacy_id:
                post = Post.objects.select_related("author", "author__profile").filter(id=legacy_id).first()
        if not post:
            return None

        author_avatar = (
            make_absolute_url(request, post.author.profile.profileimg.url)
            if hasattr(post.author, "profile") and post.author.profile.profileimg
            else make_absolute_url(request, "/media/blank-profile-picture.png")
        )
        return {
            "id": post.id,
            "author_id": post.author_id,
            "author": post.author.username,
            "author_profileimg": author_avatar,
            "caption": post.caption,
            "image": make_absolute_url(request, post.image.url) if post.image else None,
            "video": make_absolute_url(request, post.video.url) if post.video else None,
            "video_duration": post.video_duration,
            "audio": make_absolute_url(request, post.audio.url) if post.audio else None,
            "audio_name": post.audio_name,
            "likes_count": post.likes.count(),
            "comments_count": post.comments.filter(parent__isnull=True).count(),
            "created_at": post.created_at,
        }

    def get_is_delivered(self, obj):
        return bool(obj.is_delivered or obj.is_read)

    def get_is_me(self, obj):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return obj.sender == request.user
        return False


class ConversationSerializer(serializers.ModelSerializer):
    other_user = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = ["id", "other_user", "last_message", "unread_count", "updated_at"]

    def get_other_user(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        other = obj.participants.exclude(id=request.user.id).first()
        if other:
            profile = getattr(other, "profile", None)
            profileimg = (
                make_absolute_url(request, profile.profileimg.url)
                if profile and profile.profileimg
                else make_absolute_url(request, "/media/blank-profile-picture.png")
            )
            last_active = (profile.last_active if profile else None) or other.last_login
            is_online = bool(
                last_active and (timezone.now() - last_active).total_seconds() <= 60
            )
            return {
                "id": other.id,
                "username": other.username,
                "profileimg": profileimg,
                "bio": getattr(profile, "bio", "") if profile else "",
                "last_active": last_active,
                "is_online": is_online,
            }
        return None

    def get_last_message(self, obj):
        last = obj.messages.last()
        if last:
            preview_text = last.text
            if last.shared_post:
                preview_text = f"Shared @{last.shared_post.author.username}'s post"
            elif _extract_legacy_post_id(last.text):
                preview_text = "Shared a post"
            elif not preview_text and last.image:
                preview_text = "📷 [Image]"
            return {
                "id": last.id,
                "text": preview_text,
                "timestamp": last.timestamp,
                "sender": last.sender.username,
                "is_read": last.is_read,
            }
        return None

    def get_unread_count(self, obj):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return obj.messages.filter(is_read=False).exclude(sender=request.user).count()
        return 0
