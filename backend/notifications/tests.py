from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework.test import APIClient
from accounts.models import Follow, Profile
from .models import Notification


class FollowNotificationFlowTests(TestCase):
    def setUp(self):
        self.alice = User.objects.create_user(username="alice_test", password="password123")
        self.bob = User.objects.create_user(username="bob_test", password="password123")
        Profile.objects.get_or_create(user=self.alice)
        Profile.objects.get_or_create(user=self.bob)
        self.client_alice = APIClient()
        self.client_bob = APIClient()
        self.client_alice.force_authenticate(user=self.alice)
        self.client_bob.force_authenticate(user=self.bob)

    def test_accept_and_follow_back_does_not_repeat_follow_back_or_stay_pending(self):
        # 1. Alice follows Bob
        res = self.client_alice.post("/api/accounts/follow/", {"user_id": self.bob.id}, format="json")
        self.assertEqual(res.status_code, 201)

        bob_notifs = self.client_bob.get("/api/notifications/").json()["data"]
        self.assertEqual(len(bob_notifs), 1)
        self.assertTrue(bob_notifs[0]["is_follow_pending"])
        self.assertTrue(bob_notifs[0]["can_follow_back"])
        self.assertEqual(bob_notifs[0]["follow_back_status"], "none")
        self.assertFalse(bob_notifs[0]["is_read"])

        # 2. Bob accepts Alice
        accept_res = self.client_bob.post(f"/api/accounts/follow/accept/{self.alice.id}/")
        self.assertEqual(accept_res.status_code, 200)
        self.assertTrue(accept_res.json()["data"]["can_follow_back"])
        self.assertEqual(accept_res.json()["data"]["follow_back_status"], "none")

        bob_notifs_after_accept = self.client_bob.get("/api/notifications/").json()["data"]
        self.assertEqual(len(bob_notifs_after_accept), 1)
        self.assertEqual(bob_notifs_after_accept[0]["text"], "started following you.")
        self.assertTrue(bob_notifs_after_accept[0]["is_read"])
        self.assertFalse(bob_notifs_after_accept[0]["is_follow_pending"])
        self.assertTrue(bob_notifs_after_accept[0]["can_follow_back"])

        # 3. Bob follows Alice back -> Bob's notification must NOT offer Follow Back again
        fb_res = self.client_bob.post("/api/accounts/follow/", {"user_id": self.alice.id}, format="json")
        self.assertEqual(fb_res.status_code, 201)

        bob_notifs_after_fb = self.client_bob.get("/api/notifications/").json()["data"]
        self.assertEqual(len(bob_notifs_after_fb), 1)
        self.assertFalse(bob_notifs_after_fb[0]["can_follow_back"])
        self.assertEqual(bob_notifs_after_fb[0]["follow_back_status"], "pending")
        self.assertTrue(bob_notifs_after_fb[0]["is_read"])

        # 4. Alice sees BOTH "accepted your follow invitation." (no pending buttons)
        #    AND Bob's new "sent you a follow invitation." (with pending buttons)
        alice_notifs = self.client_alice.get("/api/notifications/").json()["data"]
        self.assertEqual(len(alice_notifs), 2)
        by_text = {n["text"]: n for n in alice_notifs}
        self.assertIn("accepted your follow invitation.", by_text)
        self.assertIn("sent you a follow invitation.", by_text)
        self.assertFalse(by_text["accepted your follow invitation."]["is_follow_pending"])
        self.assertFalse(by_text["accepted your follow invitation."]["can_follow_back"])
        self.assertTrue(by_text["sent you a follow invitation."]["is_follow_pending"])

    def test_mark_read_endpoints_and_stale_reconciliation(self):
        # Create stale invitation notification where Follow is already accepted
        Follow.objects.create(follower=self.alice, following=self.bob, status="accepted")
        notif = Notification.objects.create(
            recipient=self.bob,
            sender=self.alice,
            notification_type="follow",
            text="sent you a follow invitation.",
            is_read=False,
        )

        # GET /api/notifications/ reconciles stale row
        res = self.client_bob.get("/api/notifications/")
        self.assertEqual(res.status_code, 200)
        data = res.json()["data"]
        self.assertEqual(data[0]["text"], "started following you.")
        self.assertTrue(data[0]["is_read"])
        self.assertFalse(data[0]["is_follow_pending"])

        # Both /read/ and /mark-read/ work
        notif2 = Notification.objects.create(
            recipient=self.bob,
            sender=self.alice,
            notification_type="like",
            text="liked your post.",
            is_read=False,
        )
        self.assertEqual(self.client_bob.post(f"/api/notifications/{notif2.id}/read/").status_code, 200)
        self.assertEqual(self.client_bob.post(f"/api/notifications/{notif.id}/mark-read/").status_code, 200)
