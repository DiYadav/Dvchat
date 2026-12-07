from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from accounts.models import Follow, touch_user_activity
from .models import Notification
from .serializers import NotificationSerializer


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        # Reconcile any stale follow-invitation notifications with actual Follow state
        pending_notifs = request.user.notifications.filter(
            notification_type="follow",
            text="sent you a follow invitation.",
        )
        for notif in pending_notifs:
            follow_rel = Follow.objects.filter(
                follower=notif.sender,
                following=request.user,
            ).first()
            if not follow_rel:
                notif.delete()
            elif follow_rel.status == "accepted":
                notif.text = "started following you."
                notif.is_read = True
                notif.save(update_fields=["text", "is_read"])

        notifications = request.user.notifications.all()[:30]
        unread_count = request.user.notifications.filter(is_read=False).count()
        serializer = NotificationSerializer(notifications, many=True, context={"request": request})
        return Response(
            {
                "status": "success",
                "unread_count": unread_count,
                "data": serializer.data,
            },
            status=status.HTTP_200_OK,
        )


class MarkNotificationReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, notification_id):
        notification = request.user.notifications.filter(id=notification_id).first()
        if not notification:
            return Response({"detail": "Notification not found."}, status=status.HTTP_404_NOT_FOUND)

        notification.is_read = True
        notification.save()
        return Response({"status": "success", "message": "Notification marked as read."}, status=status.HTTP_200_OK)


class MarkAllNotificationsReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        request.user.notifications.filter(is_read=False).update(is_read=True)
        return Response({"status": "success", "message": "All notifications marked as read."}, status=status.HTTP_200_OK)


class UnreadNotificationsCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        touch_user_activity(request.user)
        count = request.user.notifications.filter(is_read=False).count()
        return Response({"status": "success", "unread_count": count}, status=status.HTTP_200_OK)
