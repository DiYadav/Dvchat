import os
from rest_framework import serializers
from django.contrib.auth.models import User
from .models import Profile, Follow, Post, PostImage, Comment, Story
from users.utils import normalize_phone_number

MAX_MEDIA_DURATION = 35.0
ALLOWED_AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".webm", ".opus"}
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".m4v", ".ogg"}
MAX_AUDIO_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB
MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024  # 50 MB


def validate_audio_upload(file):
    if not file:
        return file
    ext = os.path.splitext(file.name)[1].lower()
    content_type = getattr(file, "content_type", "") or ""
    if ext not in ALLOWED_AUDIO_EXTENSIONS and not content_type.startswith("audio/"):
        raise serializers.ValidationError("Unsupported audio file format. Use MP3, WAV, M4A, AAC, OGG, or FLAC.")
    if file.size > MAX_AUDIO_SIZE_BYTES:
        raise serializers.ValidationError("Audio file must be smaller than 20 MB.")
    return file


def validate_video_upload(file):
    if not file:
        return file
    ext = os.path.splitext(file.name)[1].lower()
    content_type = getattr(file, "content_type", "") or ""
    if ext not in ALLOWED_VIDEO_EXTENSIONS and not content_type.startswith("video/"):
        raise serializers.ValidationError("Unsupported video format. Use MP4, WebM, MOV, or M4V.")
    if file.size > MAX_VIDEO_SIZE_BYTES:
        raise serializers.ValidationError("Video file must be smaller than 50 MB.")
    return file


def apply_audio_metadata(attrs, audio):
    if audio:
        duration = float(attrs.get("audio_duration") or MAX_MEDIA_DURATION)
        attrs["audio_duration"] = max(1.0, min(MAX_MEDIA_DURATION, duration))
        attrs["audio_start"] = max(0.0, float(attrs.get("audio_start") or 0.0))
        if not (attrs.get("audio_name") or "").strip():
            attrs["audio_name"] = os.path.splitext(audio.name)[0][:120]
        else:
            attrs["audio_name"] = attrs["audio_name"].strip()[:120]
    else:
        attrs["audio_name"] = ""
        attrs["audio_start"] = 0.0
        attrs["audio_duration"] = MAX_MEDIA_DURATION


def make_absolute_url(request, path):
    if not path:
        return None
    if path.startswith("http://") or path.startswith("https://"):
        return path
    if request:
        return request.build_absolute_uri(path)
    return f"http://127.0.0.1:8000{path}"


class ReplySerializer(serializers.ModelSerializer):
    """Serializer for comment replies (one level deep)."""
    username = serializers.ReadOnlyField(source="user.username")
    user_id = serializers.ReadOnlyField(source="user.id")
    profileimg = serializers.SerializerMethodField()

    class Meta:
        model = Comment
        fields = ["id", "user_id", "username", "profileimg", "text", "parent", "created_at"]
        read_only_fields = ["id", "user_id", "username", "profileimg", "created_at"]

    def get_profileimg(self, obj):
        request = self.context.get("request")
        if hasattr(obj.user, "profile") and obj.user.profile.profileimg:
            return make_absolute_url(request, obj.user.profile.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")


class CommentSerializer(serializers.ModelSerializer):
    username = serializers.ReadOnlyField(source="user.username")
    user_id = serializers.ReadOnlyField(source="user.id")
    profileimg = serializers.SerializerMethodField()
    replies = serializers.SerializerMethodField()
    reply_count = serializers.SerializerMethodField()

    class Meta:
        model = Comment
        fields = ["id", "user_id", "username", "profileimg", "text", "parent", "replies", "reply_count", "created_at"]
        read_only_fields = ["id", "user_id", "username", "profileimg", "replies", "reply_count", "created_at"]

    def get_profileimg(self, obj):
        request = self.context.get("request")
        if hasattr(obj.user, "profile") and obj.user.profile.profileimg:
            return make_absolute_url(request, obj.user.profile.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")

    def get_replies(self, obj):
        # Only serialize replies for top-level comments
        if obj.parent_id is not None:
            return []
        request = self.context.get("request")
        return ReplySerializer(obj.replies.all(), many=True, context={"request": request}).data

    def get_reply_count(self, obj):
        if obj.parent_id is not None:
            return 0
        return obj.replies.count()


class PostImageSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()

    class Meta:
        model = PostImage
        fields = ["id", "image", "created_at"]
        read_only_fields = ["id", "created_at"]

    def get_image(self, obj):
        request = self.context.get("request")
        if obj.image:
            return make_absolute_url(request, obj.image.url)
        return None


class PostSerializer(serializers.ModelSerializer):
    author = serializers.ReadOnlyField(source="author.username")
    author_id = serializers.ReadOnlyField(source="author.id")
    author_profileimg = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    video = serializers.SerializerMethodField()
    audio = serializers.SerializerMethodField()
    likes_count = serializers.IntegerField(source="likes.count", read_only=True)
    is_liked = serializers.SerializerMethodField()
    images = PostImageSerializer(many=True, read_only=True)
    comments = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = [
            "id",
            "author",
            "author_id",
            "author_profileimg",
            "caption",
            "image",
            "video",
            "video_duration",
            "audio",
            "audio_name",
            "audio_start",
            "audio_duration",
            "images",
            "likes_count",
            "is_liked",
            "comments",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "author",
            "author_id",
            "author_profileimg",
            "image",
            "video",
            "video_duration",
            "audio",
            "audio_name",
            "audio_start",
            "audio_duration",
            "likes_count",
            "is_liked",
            "images",
            "comments",
            "created_at",
            "updated_at",
        ]

    def get_comments(self, obj):
        # Only return top-level comments (parent=None); replies are nested inside each comment
        request = self.context.get("request")
        top_level = obj.comments.filter(parent__isnull=True)
        return CommentSerializer(top_level, many=True, context={"request": request}).data

    def get_author_profileimg(self, obj):
        request = self.context.get("request")
        if hasattr(obj.author, "profile") and obj.author.profile.profileimg:
            return make_absolute_url(request, obj.author.profile.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")

    def get_image(self, obj):
        request = self.context.get("request")
        if obj.image:
            return make_absolute_url(request, obj.image.url)
        return None

    def get_video(self, obj):
        request = self.context.get("request")
        if obj.video:
            return make_absolute_url(request, obj.video.url)
        return None

    def get_audio(self, obj):
        request = self.context.get("request")
        if obj.audio:
            return make_absolute_url(request, obj.audio.url)
        return None

    def get_is_liked(self, obj):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return obj.likes.filter(id=request.user.id).exists()
        return False


class PostCreateSerializer(serializers.ModelSerializer):
    caption = serializers.CharField(required=False, allow_blank=True, default="")
    image = serializers.ImageField(required=False, allow_null=True)
    video = serializers.FileField(required=False, allow_null=True)
    video_duration = serializers.FloatField(required=False, default=0.0, min_value=0.0, max_value=35.0)
    audio = serializers.FileField(required=False, allow_null=True)
    audio_name = serializers.CharField(required=False, allow_blank=True, default="", max_length=120)
    audio_start = serializers.FloatField(required=False, default=0.0, min_value=0.0)
    audio_duration = serializers.FloatField(required=False, default=35.0, min_value=1.0, max_value=35.0)

    class Meta:
        model = Post
        fields = [
            "id",
            "caption",
            "image",
            "video",
            "video_duration",
            "audio",
            "audio_name",
            "audio_start",
            "audio_duration",
        ]
        read_only_fields = ["id"]

    def validate_audio(self, file):
        return validate_audio_upload(file)

    def validate_video(self, file):
        return validate_video_upload(file)

    def validate(self, attrs):
        caption = (attrs.get("caption") or "").strip()
        image = attrs.get("image")
        video = attrs.get("video")
        audio = attrs.get("audio")

        if not caption and not image and not video and not self.instance:
            raise serializers.ValidationError("Please provide a caption, image, or video (max 35s) for your post.")
        if image and video:
            raise serializers.ValidationError("Please upload either an image or a video, not both.")
        if audio and not image:
            raise serializers.ValidationError("Background music can only be attached to an image post.")

        attrs["caption"] = caption
        apply_audio_metadata(attrs, audio)
        if video:
            dur = float(attrs.get("video_duration") or 0.0)
            if dur > MAX_MEDIA_DURATION:
                raise serializers.ValidationError("Video duration cannot exceed 35 seconds.")
            attrs["video_duration"] = max(0.0, min(MAX_MEDIA_DURATION, dur))
        else:
            attrs["video_duration"] = 0.0
        return attrs


class MyProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    phone_number = serializers.CharField(required=False, allow_blank=True, allow_null=True, max_length=20)
    profileimg = serializers.ImageField(required=False, allow_null=True)
    profileimg_url = serializers.SerializerMethodField()
    has_face_registered = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = [
            "id",
            "username",
            "email",
            "phone_number",
            "bio",
            "location",
            "profileimg",
            "profileimg_url",
            "is_face_login_enabled",
            "has_face_registered",
            "is_private",
        ]
        read_only_fields = ["id", "username", "email", "has_face_registered","profileimg_url",]

    def validate_phone_number(self, value):
        try:
            normalized = normalize_phone_number(value)
        except ValueError as e:
            raise serializers.ValidationError(str(e))
        if normalized:
            qs = Profile.objects.filter(phone_number=normalized)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError("This phone number is already linked to another account.")
        return normalized

    def get_profileimg_url(self, obj):
        request = self.context.get("request")
        if obj.profileimg:
            return make_absolute_url(request, obj.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")

    def get_has_face_registered(self, obj):
        return bool(obj.face_encoding)


class FaceSettingsSerializer(serializers.Serializer):
    is_face_login_enabled = serializers.BooleanField(required=False)
    face_image = serializers.CharField(required=False, write_only=True, allow_blank=True)


class FollowSerializer(serializers.ModelSerializer):
    follower = serializers.ReadOnlyField(source="follower.username")

    class Meta:
        model = Follow
        fields = ["id", "follower", "following", "status", "created_at"]
        read_only_fields = ["id", "follower", "created_at"]

    def validate(self, attrs):
        request = self.context["request"]
        following = attrs.get("following")

        if request.user == following:
            raise serializers.ValidationError("You cannot follow yourself.")

        if Follow.objects.filter(follower=request.user, following=following).exists():
            raise serializers.ValidationError("You have already sent a follow request to this user.")
        return attrs

    def create(self, validated_data):
        return Follow.objects.create(follower=self.context["request"].user, **validated_data)


class FollowRequestSerializer(serializers.ModelSerializer):
    follower_id = serializers.ReadOnlyField(source="follower.id")
    follower_username = serializers.ReadOnlyField(source="follower.username")
    follower_profileimg = serializers.SerializerMethodField()
    follower_bio = serializers.SerializerMethodField()

    class Meta:
        model = Follow
        fields = [
            "id",
            "follower_id",
            "follower_username",
            "follower_profileimg",
            "follower_bio",
            "status",
            "created_at",
        ]

    def get_follower_profileimg(self, obj):
        request = self.context.get("request")
        if hasattr(obj.follower, "profile") and obj.follower.profile.profileimg:
            return make_absolute_url(request, obj.follower.profile.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")

    def get_follower_bio(self, obj):
        return getattr(obj.follower.profile, "bio", "") if hasattr(obj.follower, "profile") else ""


class UserCardSerializer(serializers.ModelSerializer):
    bio = serializers.CharField(source="profile.bio", read_only=True, default="")
    profileimg = serializers.SerializerMethodField()
    is_following = serializers.SerializerMethodField()
    follow_status = serializers.SerializerMethodField()
    can_follow_back = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "bio",
            "profileimg",
            "is_following",
            "follow_status",
            "can_follow_back",
        ]

    def get_profileimg(self, obj):
        request = self.context.get("request")
        if hasattr(obj, "profile") and obj.profile.profileimg:
            return make_absolute_url(request, obj.profile.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")

    def get_is_following(self, obj):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return Follow.objects.filter(
                follower=request.user, following=obj, status="accepted"
            ).exists()
        return False

    def get_follow_status(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return "none"
        rel = Follow.objects.filter(follower=request.user, following=obj).first()
        if not rel:
            return "none"
        return rel.status  # 'pending' or 'accepted'

    def get_can_follow_back(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        # Target user follows me, but I do not follow target user
        they_follow_me = Follow.objects.filter(
            follower=obj, following=request.user, status="accepted"
        ).exists()
        i_follow_them = Follow.objects.filter(
            follower=request.user, following=obj
        ).exists()
        return they_follow_me and not i_follow_them


class StorySerializer(serializers.ModelSerializer):
    author = serializers.ReadOnlyField(source="author.username")
    author_id = serializers.ReadOnlyField(source="author.id")
    author_profileimg = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    audio = serializers.SerializerMethodField()
    is_viewed = serializers.SerializerMethodField()
    viewers_count = serializers.SerializerMethodField()

    class Meta:
        model = Story
        fields = [
            "id",
            "author_id",
            "author",
            "author_profileimg",
            "image",
            "audio",
            "audio_name",
            "audio_start",
            "audio_duration",
            "text",
            "gradient_id",
            "is_viewed",
            "viewers_count",
            "created_at",
            "expires_at",
        ]
        read_only_fields = fields

    def get_author_profileimg(self, obj):
        request = self.context.get("request")
        if hasattr(obj.author, "profile") and obj.author.profile.profileimg:
            return make_absolute_url(request, obj.author.profile.profileimg.url)
        return make_absolute_url(request, "/media/blank-profile-picture.png")

    def get_image(self, obj):
        request = self.context.get("request")
        if obj.image:
            return make_absolute_url(request, obj.image.url)
        return None

    def get_audio(self, obj):
        request = self.context.get("request")
        if obj.audio:
            return make_absolute_url(request, obj.audio.url)
        return None

    def get_is_viewed(self, obj):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return obj.viewers.filter(id=request.user.id).exists()
        return False

    def get_viewers_count(self, obj):
        return obj.viewers.exclude(id=obj.author_id).count()


class StoryCreateSerializer(serializers.ModelSerializer):
    text = serializers.CharField(required=False, allow_blank=True, default="", max_length=200)
    image = serializers.ImageField(required=False, allow_null=True)
    audio = serializers.FileField(required=False, allow_null=True)
    audio_name = serializers.CharField(required=False, allow_blank=True, default="", max_length=120)
    audio_start = serializers.FloatField(required=False, default=0.0, min_value=0.0)
    audio_duration = serializers.FloatField(required=False, default=35.0, min_value=1.0, max_value=35.0)
    gradient_id = serializers.CharField(required=False, allow_blank=True, default="teal-emerald", max_length=40)

    class Meta:
        model = Story
        fields = ["image", "audio", "audio_name", "audio_start", "audio_duration", "text", "gradient_id"]

    def validate_audio(self, file):
        return validate_audio_upload(file)

    def validate(self, attrs):
        image = attrs.get("image")
        audio = attrs.get("audio")
        text = (attrs.get("text") or "").strip()
        if not image and not text:
            raise serializers.ValidationError("Please provide an image or text for your story.")
        if audio and not image:
            raise serializers.ValidationError("Background music can only be attached to an image story.")

        attrs["text"] = text
        if not attrs.get("gradient_id"):
            attrs["gradient_id"] = "teal-emerald"

        apply_audio_metadata(attrs, audio)
        return attrs
