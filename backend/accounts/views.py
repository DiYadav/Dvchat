import base64
import io
import numpy as np
from PIL import Image
import face_recognition

from datetime import timedelta
from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Profile, Follow, Post, PostImage, Comment, Story
from .serializers import (
    MyProfileSerializer,
    FaceSettingsSerializer,
    FollowSerializer,
    FollowRequestSerializer,
    UserCardSerializer,
    PostSerializer,
    PostCreateSerializer,
    PostImageSerializer,
    CommentSerializer,
    ReplySerializer,
    StorySerializer,
    StoryCreateSerializer,
    make_absolute_url,
)

try:
    from notifications.models import Notification
except ImportError:
    Notification = None

try:
    from chats.models import Conversation, Message
except ImportError:
    Conversation = None
    Message = None


class MyProfileAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        serializer = MyProfileSerializer(profile, context={"request": request})
        return Response(
            {
                "status": "success",
                "message": "Profile retrieved successfully.",
                "data": serializer.data,
            },
            status=status.HTTP_200_OK,
        )

    def patch(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        print("REQUEST FILES:", request.FILES)
        serializer = MyProfileSerializer(
            profile, data=request.data, partial=True, context={"request": request}
        )
        if serializer.is_valid():
            serializer.save()
            return Response(
                {
                    "status": "success",
                    "message": "Profile updated successfully.",
                    "data": serializer.data,
                },
                status=status.HTTP_200_OK,
            )
        print("SERIALZER ERRORS:", serializer.errors)
        return Response(
            {"status": "error", "errors": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    def delete(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)

        # Check whether a custom profile image exists
        if profile.profileimg:
            # Delete the existing image from storage
            profile.profileimg.delete(save=False)

        # Set the default profile image
        profile.profileimg = "blank-profile-picture.png"
        profile.save(update_fields=["profileimg"])

        serializer = MyProfileSerializer(
            profile,
            context={"request": request}
        )

        return Response(
            {
                "status": "success",
                "message": "Profile image deleted successfully.",
                "data": serializer.data,
            },
            status=status.HTTP_200_OK,
        )


class FaceSettingsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        return Response(
            {
                "status": "success",
                "data": {
                    "has_face_registered": bool(profile.face_encoding),
                    "is_face_login_enabled": profile.is_face_login_enabled,
                },
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        face_image_data = request.data.get("face_image")

        if not face_image_data:
            return Response(
                {"status": "error", "message": "Face image is required for enrollment."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            if "," in face_image_data:
                image_string = face_image_data.split(",", 1)[1]
            else:
                image_string = face_image_data

            decoded_image = base64.b64decode(image_string)
            pil_image = Image.open(io.BytesIO(decoded_image)).convert("RGB")
            np_image = np.array(pil_image)

            encodings = face_recognition.face_encodings(np_image)
            if len(encodings) == 0:
                return Response(
                    {"status": "error", "message": "No face detected in the image. Please try again with clear lighting."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            encoding_bytes = encodings[0].astype(np.float64).tobytes()
            profile.face_encoding = encoding_bytes
            profile.face_image = ContentFile(decoded_image, name=f"{request.user.username}_face.jpg")
            profile.is_face_login_enabled = True
            profile.save()

            return Response(
                {
                    "status": "success",
                    "message": "Face recognition successfully enrolled and enabled.",
                    "data": {
                        "has_face_registered": True,
                        "is_face_login_enabled": True,
                    },
                },
                status=status.HTTP_200_OK,
            )
        except Exception as e:
            return Response(
                {"status": "error", "message": f"Failed to process face: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def patch(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        enabled = request.data.get("is_face_login_enabled")

        if enabled is None:
            return Response(
                {"status": "error", "message": "'is_face_login_enabled' boolean is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if enabled and not profile.face_encoding:
            return Response(
                {"status": "error", "message": "Cannot enable face login before enrolling a face."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        profile.is_face_login_enabled = bool(enabled)
        profile.save()

        return Response(
            {
                "status": "success",
                "message": f"Face login has been {'enabled' if profile.is_face_login_enabled else 'disabled'}.",
                "data": {
                    "has_face_registered": bool(profile.face_encoding),
                    "is_face_login_enabled": profile.is_face_login_enabled,
                },
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        profile.face_encoding = None
        if profile.face_image:
            profile.face_image.delete(save=False)
            profile.face_image = None
        profile.is_face_login_enabled = False
        profile.save()

        return Response(
            {
                "status": "success",
                "message": "Face data successfully removed.",
                "data": {
                    "has_face_registered": False,
                    "is_face_login_enabled": False,
                },
            },
            status=status.HTTP_200_OK,
        )


class UserProfileDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, username):
        clean_user = username.strip() if username else ""
        if clean_user.lower() == "me" or clean_user.lower() == request.user.username.lower():
            target_user = request.user
        else:
            target_user = User.objects.filter(username__iexact=clean_user).first()
            if not target_user:
                return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        profile, _ = Profile.objects.get_or_create(user=target_user)

        # Follow relationship from request.user to target_user
        my_rel = Follow.objects.filter(follower=request.user, following=target_user).first()
        follow_status = my_rel.status if my_rel else "none"  # 'none' | 'pending' | 'accepted'

        # Incoming pending follow invitation from target_user to request.user
        incoming_invitation = Follow.objects.filter(
            follower=target_user, following=request.user, status="pending"
        ).first()

        # Follow back opportunity
        they_follow_me = Follow.objects.filter(
            follower=target_user, following=request.user, status="accepted"
        ).exists()
        can_follow_back = they_follow_me and (follow_status == "none")

        followers_count = target_user.follower_set.filter(status="accepted").count()
        following_count = target_user.following_set.filter(status="accepted").count()

        posts = Post.objects.filter(author=target_user).order_by("-created_at")
        posts_data = PostSerializer(posts, many=True, context={"request": request}).data

        # Hide posts for private accounts the viewer doesn't follow
        is_private = profile.is_private
        if is_private and not (target_user == request.user) and follow_status != "accepted":
            posts_data = []

        profileimg = (
            make_absolute_url(request, profile.profileimg.url)
            if profile.profileimg
            else make_absolute_url(request, "/media/blank-profile-picture.png")
        )

        return Response(
            {
                "status": "success",
                "data": {
                    "id": target_user.id,
                    "username": target_user.username,
                    "bio": profile.bio,
                    "location": profile.location,
                    "profileimg": profileimg,
                    "is_following": follow_status == "accepted",
                    "follow_status": follow_status,  # 'none', 'pending', 'accepted'
                    "has_incoming_invitation": bool(incoming_invitation),
                    "can_follow_back": can_follow_back,
                    "is_self": target_user == request.user,
                    "followers_count": followers_count,
                    "following_count": following_count,
                    "is_private": profile.is_private,
                    "posts": posts_data,
                },
            },
            status=status.HTTP_200_OK,
        )


class FollowAPIView(APIView):
    """
    Sends a follow invitation. Defaults to status='pending'.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        target_user_id = request.data.get("user_id") or request.data.get("following")
        if not target_user_id:
            return Response({"detail": "user_id or following is required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            target_user = User.objects.get(id=target_user_id)
        except User.DoesNotExist:
            return Response({"detail": "Target user not found."}, status=status.HTTP_404_NOT_FOUND)

        if target_user == request.user:
            return Response({"detail": "You cannot follow yourself."}, status=status.HTTP_400_BAD_REQUEST)

        follow, created = Follow.objects.get_or_create(
            follower=request.user,
            following=target_user,
            defaults={"status": "pending"}
        )

        if not created and follow.status == "accepted":
            return Response(
                {"detail": "You are already following this user.", "follow_status": "accepted"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Only send notification when a brand-new follow request is created
        # (not when re-sending or when the record already existed)
        if created and Notification:
            try:
                Notification.objects.update_or_create(
                    recipient=target_user,
                    sender=request.user,
                    notification_type="follow",
                    text="sent you a follow invitation.",
                    defaults={"is_read": False},
                )
            except Exception:
                pass

        # If target_user already follows request.user, mark any unread follow notification from them as read
        if Notification and Follow.objects.filter(follower=target_user, following=request.user, status="accepted").exists():
            try:
                Notification.objects.filter(
                    recipient=request.user,
                    sender=target_user,
                    notification_type="follow",
                    is_read=False,
                ).update(is_read=True)
            except Exception:
                pass

        return Response(
            {
                "status": "success",
                "message": f"Follow invitation sent to {target_user.username}.",
                "data": {
                    "follow_status": follow.status,
                    "follow_back_status": follow.status,
                    "is_following": follow.status == "accepted",
                    "followers_count": target_user.follower_set.filter(status="accepted").count(),
                },
            },
            status=status.HTTP_201_CREATED,
        )


class AcceptFollowAPIView(APIView):
    """
    Accepts an incoming follow invitation from user_id.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, user_id):
        follow = Follow.objects.filter(follower_id=user_id, following=request.user, status="pending").first()
        if not follow:
            return Response({"detail": "No pending follow invitation found from this user."}, status=status.HTTP_404_NOT_FOUND)

        follow.status = "accepted"
        follow.save()

        if Notification:
            try:
                # Resolve the recipient's incoming follow invitation notification so it doesn't stay pending/unread
                Notification.objects.filter(
                    recipient=request.user,
                    sender=follow.follower,
                    notification_type="follow",
                    text="sent you a follow invitation.",
                ).update(text="started following you.", is_read=True)

                # Notify the follower that their invitation was accepted
                Notification.objects.update_or_create(
                    recipient=follow.follower,
                    sender=request.user,
                    notification_type="follow",
                    text="accepted your follow invitation.",
                    defaults={"is_read": False},
                )
            except Exception:
                pass

        reverse_follow = Follow.objects.filter(follower=request.user, following_id=user_id).first()
        follow_back_status = reverse_follow.status if reverse_follow else "none"

        return Response(
            {
                "status": "success",
                "message": f"You accepted @{follow.follower.username}'s follow invitation.",
                "data": {
                    "can_follow_back": follow_back_status == "none",
                    "follow_back_status": follow_back_status,
                    "followers_count": request.user.follower_set.filter(status="accepted").count(),
                },
            },
            status=status.HTTP_200_OK,
        )


class DeclineFollowAPIView(APIView):
    """
    Declines an incoming follow invitation from user_id.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, user_id):
        follow = Follow.objects.filter(follower_id=user_id, following=request.user, status="pending").first()
        if not follow:
            return Response({"detail": "No pending follow invitation found."}, status=status.HTTP_404_NOT_FOUND)

        follow.delete()
        if Notification:
            try:
                Notification.objects.filter(
                    recipient=request.user,
                    sender_id=user_id,
                    notification_type="follow",
                    text="sent you a follow invitation.",
                ).delete()
            except Exception:
                pass
        return Response({"status": "success", "message": "Follow invitation declined."}, status=status.HTTP_200_OK)


class FollowRequestsListView(APIView):
    """
    Returns pending follow invitations received by the current user.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        pending_requests = Follow.objects.filter(following=request.user, status="pending")
        serializer = FollowRequestSerializer(pending_requests, many=True, context={"request": request})
        return Response({"status": "success", "data": serializer.data}, status=status.HTTP_200_OK)


class UnfollowAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def _cleanup_cancelled_notification(self, sender, target_id, was_pending):
        if was_pending and Notification:
            try:
                Notification.objects.filter(
                    recipient_id=target_id,
                    sender=sender,
                    notification_type="follow",
                    text="sent you a follow invitation.",
                ).delete()
            except Exception:
                pass

    def delete(self, request, user_id):
        follow = Follow.objects.filter(follower=request.user, following_id=user_id).first()
        if not follow:
            return Response({"detail": "You are not following this user."}, status=status.HTTP_404_NOT_FOUND)

        was_pending = follow.status == "pending"
        follow.delete()
        self._cleanup_cancelled_notification(request.user, user_id, was_pending)
        target_user = User.objects.filter(id=user_id).first()
        followers_count = target_user.follower_set.filter(status="accepted").count() if target_user else 0

        return Response(
            {
                "status": "success",
                "message": "User unfollowed successfully.",
                "data": {"is_following": False, "follow_status": "none", "followers_count": followers_count},
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request, user_id=None):
        target_id = user_id or request.data.get("user_id") or request.data.get("following")
        if not target_id:
            return Response({"detail": "user_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        follow = Follow.objects.filter(follower=request.user, following_id=target_id).first()
        if not follow:
            return Response({"detail": "You are not following this user."}, status=status.HTTP_404_NOT_FOUND)

        was_pending = follow.status == "pending"
        follow.delete()
        self._cleanup_cancelled_notification(request.user, target_id, was_pending)
        target_user = User.objects.filter(id=target_id).first()
        followers_count = target_user.follower_set.filter(status="accepted").count() if target_user else 0

        return Response(
            {
                "status": "success",
                "message": "User unfollowed successfully.",
                "data": {"is_following": False, "follow_status": "none", "followers_count": followers_count},
            },
            status=status.HTTP_200_OK,
        )


class FollowersListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        username = request.query_params.get("username", "").strip()
        if username:
            target_user = User.objects.filter(username__iexact=username).first()
            if not target_user:
                return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        else:
            target_user = request.user
        follower_users = User.objects.filter(following_set__following=target_user, following_set__status="accepted")
        serializer = UserCardSerializer(follower_users, many=True, context={"request": request})
        return Response({"status": "success", "data": serializer.data}, status=status.HTTP_200_OK)


class FollowingListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        username = request.query_params.get("username", "").strip()
        if username:
            target_user = User.objects.filter(username__iexact=username).first()
            if not target_user:
                return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        else:
            target_user = request.user
        following_users = User.objects.filter(follower_set__follower=target_user, follower_set__status="accepted")
        serializer = UserCardSerializer(following_users, many=True, context={"request": request})
        return Response({"status": "success", "data": serializer.data}, status=status.HTTP_200_OK)


class SuggestionsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        # IDs the current user already follows (any status) + own ID
        exclude_ids = set(
            Follow.objects.filter(follower=request.user).values_list("following_id", flat=True)
        )
        exclude_ids.add(request.user.id)

        # IDs of users the current user follows (accepted only)
        my_following_ids = list(
            Follow.objects.filter(follower=request.user, status="accepted").values_list("following_id", flat=True)
        )

        result = []
        seen_ids = set()

        # --- Tier 1: Friends-of-friends ---
        if my_following_ids:
            fof_ids = list(
                Follow.objects.filter(follower_id__in=my_following_ids, status="accepted")
                              .exclude(following_id__in=exclude_ids)
                              .values_list("following_id", flat=True)
                              .distinct()[:20]
            )
            if fof_ids:
                fof_users = User.objects.filter(id__in=fof_ids)
                for u in fof_users:
                    if u.id in seen_ids:
                        continue
                    seen_ids.add(u.id)
                    mutual = Follow.objects.filter(
                        follower_id__in=my_following_ids, following_id=u.id, status="accepted"
                    ).count()
                    row = dict(UserCardSerializer(u, context={"request": request}).data)
                    row["mutual_count"] = mutual
                    result.append(row)
                result.sort(key=lambda x: -x.get("mutual_count", 0))

        # --- Tier 2: Recently joined users to fill up to 20 ---
        if len(result) < 20:
            remaining = 20 - len(result)
            skip_ids = exclude_ids | seen_ids
            recent = User.objects.exclude(id__in=skip_ids).order_by("-date_joined")[:remaining]
            for u in recent:
                row = dict(UserCardSerializer(u, context={"request": request}).data)
                row["mutual_count"] = 0
                result.append(row)

        return Response({"status": "success", "data": result}, status=status.HTTP_200_OK)


class UserSearchAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        if not query:
            return Response({"status": "success", "data": []}, status=status.HTTP_200_OK)

        users = User.objects.filter(
            Q(username__icontains=query) | Q(first_name__icontains=query) | Q(last_name__icontains=query)
        ).exclude(id=request.user.id)[:10]

        serializer = UserCardSerializer(users, many=True, context={"request": request})
        return Response({"status": "success", "data": serializer.data}, status=status.HTTP_200_OK)


class PostListCreateAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        following_ids = list(
            Follow.objects.filter(follower=request.user, status="accepted").values_list("following_id", flat=True)
        )
        following_ids.append(request.user.id)

        include_public = request.query_params.get("include_public") in ("1", "true", "yes")
        if include_public:
            # Show followed/self posts first, followed by public posts from other users so user can keep scrolling
            followed_posts = list(
                Post.objects.filter(author_id__in=following_ids).distinct().order_by("-created_at")
            )
            public_posts = list(
                Post.objects.filter(author__profile__is_private=False)
                .exclude(author_id__in=following_ids)
                .distinct()
                .order_by("-created_at")[:30]
            )
            posts = followed_posts + public_posts
        else:
            posts = Post.objects.filter(author_id__in=following_ids).distinct().order_by("-created_at")

        serializer = PostSerializer(posts, many=True, context={"request": request})
        return Response({"status": "success", "data": serializer.data}, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = PostCreateSerializer(data=request.data)
        if serializer.is_valid():
            post = serializer.save(author=request.user)
            return Response(
                {
                    "status": "success",
                    "message": "Post created successfully.",
                    "data": PostSerializer(post, context={"request": request}).data,
                },
                status=status.HTTP_201_CREATED,
            )
        return Response({"status": "error", "errors": serializer.errors}, status=status.HTTP_400_BAD_REQUEST)


class PostDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_object(self, post_id):
        try:
            return Post.objects.get(id=post_id)
        except Post.DoesNotExist:
            return None

    def get(self, request, post_id):
        post = self.get_object(post_id)
        if not post:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = PostSerializer(post, context={"request": request})
        return Response({"status": "success", "data": serializer.data}, status=status.HTTP_200_OK)

    def put(self, request, post_id):
        post = self.get_object(post_id)
        if not post:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)
        if post.author != request.user:
            return Response({"detail": "You can only edit your own posts."}, status=status.HTTP_403_FORBIDDEN)

        serializer = PostCreateSerializer(post, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(
                {
                    "status": "success",
                    "data": PostSerializer(post, context={"request": request}).data,
                },
                status=status.HTTP_200_OK,
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def delete(self, request, post_id):
        post = self.get_object(post_id)
        if not post:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)
        if post.author != request.user:
            return Response({"detail": "You can only delete your own posts."}, status=status.HTTP_403_FORBIDDEN)

        if post.image:
            post.image.delete(save=False)
        if post.video:
            post.video.delete(save=False)
        if post.audio:
            post.audio.delete(save=False)
        post.delete()
        return Response({"status": "success", "message": "Post deleted successfully."}, status=status.HTTP_200_OK)


class LikePostAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, post_id):
        try:
            post = Post.objects.get(id=post_id)
        except Post.DoesNotExist:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)

        if post.likes.filter(id=request.user.id).exists():
            return Response({"detail": "You already liked this post."}, status=status.HTTP_400_BAD_REQUEST)

        post.likes.add(request.user)
        return Response(
            {
                "status": "success",
                "message": "Post liked successfully.",
                "data": {"is_liked": True, "no_of_likes": post.likes.count()},
            },
            status=status.HTTP_200_OK,
        )


class UnlikePostAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, post_id):
        try:
            post = Post.objects.get(id=post_id)
        except Post.DoesNotExist:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)

        if not post.likes.filter(id=request.user.id).exists():
            return Response({"detail": "You have not liked this post."}, status=status.HTTP_400_BAD_REQUEST)

        post.likes.remove(request.user)
        return Response(
            {
                "status": "success",
                "message": "Post unliked successfully.",
                "data": {"is_liked": False, "no_of_likes": post.likes.count()},
            },
            status=status.HTTP_200_OK,
        )


class ToggleLikePostAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, post_id):
        try:
            post = Post.objects.get(id=post_id)
        except Post.DoesNotExist:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)

        if post.likes.filter(id=request.user.id).exists():
            post.likes.remove(request.user)
            is_liked = False
        else:
            post.likes.add(request.user)
            is_liked = True
            if post.author != request.user and Notification:
                try:
                    Notification.objects.create(
                        recipient=post.author,
                        sender=request.user,
                        notification_type="like",
                        post=post,
                        text="liked your post.",
                    )
                except Exception:
                    pass

        return Response(
            {
                "status": "success",
                "data": {
                    "is_liked": is_liked,
                    "no_of_likes": post.likes.count(),
                },
            },
            status=status.HTTP_200_OK,
        )


class PostImageCreateAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, post_id):
        try:
            post = Post.objects.get(id=post_id)
        except Post.DoesNotExist:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)

        if post.author != request.user:
            return Response({"detail": "You can only add images to your own posts."}, status=status.HTTP_403_FORBIDDEN)

        serializer = PostImageSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save(post=post)
            return Response({"status": "success", "data": serializer.data}, status=status.HTTP_201_CREATED)
        return Response({"status": "error", "errors": serializer.errors}, status=status.HTTP_400_BAD_REQUEST)


class CommentCreateAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, post_id):
        try:
            post = Post.objects.get(id=post_id)
        except Post.DoesNotExist:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)

        text = request.data.get("comment_text") or request.data.get("text")
        if not text or not str(text).strip():
            return Response({"detail": "Comment text cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)

        comment = Comment.objects.create(post=post, user=request.user, text=str(text).strip())

        if post.author != request.user and Notification:
            try:
                Notification.objects.create(
                    recipient=post.author,
                    sender=request.user,
                    notification_type="comment",
                    post=post,
                    comment=comment,
                    text=f"commented: {str(text).strip()[:40]}",
                )
            except Exception:
                pass

        return Response(
            {
                "status": "success",
                "message": "Comment posted successfully.",
                "data": CommentSerializer(comment, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class CommentReplyAPIView(APIView):
    """
    POST /accounts/posts/<post_id>/comments/<comment_id>/replies/
    Create a reply to a specific comment.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, post_id, comment_id):
        try:
            post = Post.objects.get(id=post_id)
        except Post.DoesNotExist:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            parent_comment = Comment.objects.get(id=comment_id, post=post)
        except Comment.DoesNotExist:
            return Response({"detail": "Comment not found."}, status=status.HTTP_404_NOT_FOUND)

        # Prevent nested-nested replies (keep it one level deep)
        if parent_comment.parent_id is not None:
            return Response(
                {"detail": "Replies to replies are not supported. Reply to the original comment instead."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        text = request.data.get("comment_text") or request.data.get("text")
        if not text or not str(text).strip():
            return Response({"detail": "Reply text cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)

        reply = Comment.objects.create(
            post=post,
            user=request.user,
            parent=parent_comment,
            text=str(text).strip(),
        )

        # Notify the original commenter (if not the same user)
        if parent_comment.user != request.user and Notification:
            try:
                Notification.objects.create(
                    recipient=parent_comment.user,
                    sender=request.user,
                    notification_type="comment",
                    post=post,
                    text=f"replied to your comment: {str(text).strip()[:40]}",
                )
            except Exception:
                pass

        return Response(
            {
                "status": "success",
                "message": "Reply posted successfully.",
                "data": ReplySerializer(reply, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class DeleteAccountAPIView(APIView):
    """
    POST /accounts/delete-account/
    Permanently deletes the authenticated user's account and all associated data.
    Requires password confirmation: { "password": "..." }
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        password = request.data.get("password", "")
        if not password:
            return Response(
                {"status": "error", "message": "Password is required to confirm account deletion."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not request.user.check_password(password):
            return Response(
                {"status": "error", "message": "Incorrect password. Please try again."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user = request.user
        username = user.username
        user.delete()
        return Response(
            {"status": "success", "message": f"Account @{username} has been permanently deleted."},
            status=status.HTTP_200_OK,
        )


class SharePostAPIView(APIView):
    """
    POST /accounts/posts/<post_id>/share/
    Share a post to one or more friends via chat message.
    Body: { "user_ids": [1, 2, ...], "note": "optional message" }
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, post_id):
        if not Conversation or not Message:
            return Response(
                {"status": "error", "message": "Chat module not available."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        try:
            post = Post.objects.get(id=post_id)
        except Post.DoesNotExist:
            return Response({"detail": "Post not found."}, status=status.HTTP_404_NOT_FOUND)

        user_ids = request.data.get("user_ids", [])
        note = request.data.get("note", "").strip()

        if not user_ids:
            return Response(
                {"status": "error", "message": "At least one user_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        sent_to = []
        errors = []

        for uid in user_ids:
            try:
                target_user = User.objects.get(id=uid)
                if target_user == request.user:
                    continue

                # Find or create a conversation
                conversation = (
                    Conversation.objects.filter(participants=request.user)
                    .filter(participants=target_user)
                    .first()
                )
                if not conversation:
                    conversation = Conversation.objects.create()
                    conversation.participants.add(request.user, target_user)

                # Send the message with exact post reference (optional note only in text)
                Message.objects.create(
                    conversation=conversation,
                    sender=request.user,
                    text=note,
                    shared_post=post,
                )
                conversation.save()

                # Notify the recipient
                if Notification:
                    try:
                        Notification.objects.create(
                            recipient=target_user,
                            sender=request.user,
                            notification_type="message",
                            text=f"Shared a post with you.",
                        )
                    except Exception:
                        pass

                sent_to.append(target_user.username)

            except User.DoesNotExist:
                errors.append(f"User {uid} not found.")
            except Exception as e:
                errors.append(str(e))

        return Response(
            {
                "status": "success",
                "message": f"Post shared with {len(sent_to)} friend(s).",
                "sent_to": sent_to,
                "errors": errors,
            },
            status=status.HTTP_200_OK,
        )


class StoryListCreateAPIView(APIView):
    """
    GET:  Returns active (<24h) stories grouped by user (own stories + accepted followed users).
          Also prunes expired stories so only 24h stories remain active.
    POST: Creates a new 24h story (image and/or text + gradient_id).
    """
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        now = timezone.now()
        # Clean up expired stories (> 24h) and their media files
        expired_stories = Story.objects.filter(expires_at__lte=now)
        for expired in expired_stories:
            if expired.image:
                expired.image.delete(save=False)
            if expired.audio:
                expired.audio.delete(save=False)
        expired_stories.delete()

        following_ids = list(
            Follow.objects.filter(follower=request.user, status="accepted")
            .values_list("following_id", flat=True)
        )
        allowed_author_ids = following_ids + [request.user.id]

        active_stories = (
            Story.objects.filter(author_id__in=allowed_author_ids, expires_at__gt=now)
            .select_related("author", "author__profile")
            .prefetch_related("viewers")
            .order_by("created_at")
        )

        serialized = StorySerializer(active_stories, many=True, context={"request": request}).data

        grouped_map = {}
        for item in serialized:
            uid = item["author_id"]
            if uid not in grouped_map:
                grouped_map[uid] = {
                    "user_id": uid,
                    "username": item["author"],
                    "avatar": item["author_profileimg"],
                    "is_own": uid == request.user.id,
                    "stories": [],
                }
            grouped_map[uid]["stories"].append(item)

        own_group = grouped_map.pop(request.user.id, None)
        other_groups = list(grouped_map.values())
        # Keep unseen story groups first, ordered newest-story-first within each bucket
        unseen_groups = [g for g in other_groups if any(not s["is_viewed"] for s in g["stories"])]
        seen_groups = [g for g in other_groups if all(s["is_viewed"] for s in g["stories"])]
        unseen_groups.sort(key=lambda g: g["stories"][-1]["created_at"], reverse=True)
        seen_groups.sort(key=lambda g: g["stories"][-1]["created_at"], reverse=True)

        ordered_groups = ([own_group] if own_group else []) + unseen_groups + seen_groups

        return Response(
            {
                "status": "success",
                "following_count": len(following_ids),
                "data": ordered_groups,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = StoryCreateSerializer(data=request.data)
        if serializer.is_valid():
            story = serializer.save(
                author=request.user,
                expires_at=timezone.now() + timedelta(hours=24),
            )
            return Response(
                {
                    "status": "success",
                    "message": "Story added for 24 hours.",
                    "data": StorySerializer(story, context={"request": request}).data,
                },
                status=status.HTTP_201_CREATED,
            )
        return Response(
            {"status": "error", "errors": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )


class StoryDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, story_id):
        story = Story.objects.filter(id=story_id).first()
        if not story:
            return Response({"detail": "Story not found."}, status=status.HTTP_404_NOT_FOUND)
        if story.author != request.user:
            return Response({"detail": "You can only delete your own story."}, status=status.HTTP_403_FORBIDDEN)

        if story.image:
            story.image.delete(save=False)
        if story.audio:
            story.audio.delete(save=False)
        story.delete()
        return Response({"status": "success", "message": "Story deleted."}, status=status.HTTP_200_OK)


class MarkStoryViewedAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, story_id):
        story = Story.objects.filter(id=story_id, expires_at__gt=timezone.now()).first()
        if not story:
            return Response({"detail": "Story not found or expired."}, status=status.HTTP_404_NOT_FOUND)

        is_owner = story.author == request.user
        is_follower = Follow.objects.filter(
            follower=request.user, following=story.author, status="accepted"
        ).exists()
        if not is_owner and not is_follower:
            return Response({"detail": "Not authorized to view this story."}, status=status.HTTP_403_FORBIDDEN)

        story.viewers.add(request.user)
        return Response(
            {
                "status": "success",
                "data": {"viewers_count": story.viewers.exclude(id=story.author_id).count()},
            },
            status=status.HTTP_200_OK,
        )