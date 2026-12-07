from datetime import timedelta
from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from accounts.models import Post, Profile
from .models import Conversation, Message


class SharePostInChatTests(TestCase):
    def setUp(self):
        self.alice = User.objects.create_user(username="alice_chat", password="password123")
        self.bob = User.objects.create_user(username="bob_chat", password="password123")
        self.charlie = User.objects.create_user(username="charlie_pub", password="password123")
        Profile.objects.get_or_create(user=self.alice)
        Profile.objects.get_or_create(user=self.bob)
        Profile.objects.get_or_create(user=self.charlie, defaults={"is_private": False})

        self.client_alice = APIClient()
        self.client_bob = APIClient()
        self.client_alice.force_authenticate(user=self.alice)
        self.client_bob.force_authenticate(user=self.bob)

    def test_share_post_stores_exact_post_content_without_link_text(self):
        post = Post.objects.create(author=self.charlie, caption="Sunset at the beach!")

        share_res = self.client_alice.post(
            f"/api/accounts/posts/{post.id}/share/",
            {"user_ids": [self.bob.id], "note": "Check this out"},
            format="json",
        )
        self.assertEqual(share_res.status_code, 200)

        convo = Conversation.objects.filter(participants=self.alice).filter(participants=self.bob).first()
        self.assertIsNotNone(convo)

        msg_res = self.client_bob.get(f"/api/chats/conversations/{convo.id}/messages/")
        self.assertEqual(msg_res.status_code, 200)
        messages = msg_res.json()["data"]
        self.assertEqual(len(messages), 1)

        msg = messages[0]
        self.assertEqual(msg["text"], "Check this out")
        self.assertNotIn("[View Post]", msg["text"])
        self.assertIsNotNone(msg["shared_post"])
        self.assertEqual(msg["shared_post"]["id"], post.id)
        self.assertEqual(msg["shared_post"]["author"], "charlie_pub")
        self.assertEqual(msg["shared_post"]["caption"], "Sunset at the beach!")

        # Legacy shared-post text links still resolve shared_post cleanly
        legacy_msg = Message.objects.create(
            conversation=convo,
            sender=self.alice,
            text=f"📤 Shared a post by @charlie_pub\n🔗 [View Post]/profile/charlie_pub?post={post.id}",
        )
        msg_res2 = self.client_bob.get(f"/api/chats/conversations/{convo.id}/messages/")
        legacy_payload = [m for m in msg_res2.json()["data"] if m["id"] == legacy_msg.id][0]
        self.assertEqual(legacy_payload["shared_post"]["id"], post.id)

        # Public feed fallback includes Charlie's public post for continued scrolling
        feed_res = self.client_bob.get("/api/accounts/posts/?include_public=1")
        self.assertEqual(feed_res.status_code, 200)
        self.assertIn(post.id, [p["id"] for p in feed_res.json()["data"]])

    def test_chat_other_user_last_active_and_online_status(self):
        # Create conversation between Alice and Bob
        convo = Conversation.objects.create()
        convo.participants.add(self.alice, self.bob)

        # Backdate Bob's activity to 15 minutes ago -> offline with last_active populated
        fifteen_mins_ago = timezone.now() - timedelta(minutes=15)
        Profile.objects.filter(user=self.bob).update(last_active=fifteen_mins_ago)

        list_res = self.client_alice.get("/api/chats/conversations/")
        self.assertEqual(list_res.status_code, 200)
        other_user = list_res.json()["data"][0]["other_user"]
        self.assertFalse(other_user["is_online"])
        self.assertIsNotNone(other_user["last_active"])

        # Bob polls unread-count -> updates Bob's last_active -> Alice sees Bob online
        self.assertEqual(self.client_bob.get("/api/chats/unread-count/").status_code, 200)
        list_res2 = self.client_alice.get("/api/chats/conversations/")
        other_user2 = list_res2.json()["data"][0]["other_user"]
        self.assertTrue(other_user2["is_online"])

    def test_message_single_double_and_blue_read_ticks(self):
        convo = Conversation.objects.create()
        convo.participants.add(self.alice, self.bob)

        # 1. Alice sends a message -> neither delivered nor read (Single tick)
        send_res = self.client_alice.post(
            f"/api/chats/conversations/{convo.id}/messages/",
            {"text": "Hello Bob!"},
            format="json",
        )
        self.assertEqual(send_res.status_code, 201)
        msg_data = send_res.json()["data"]
        self.assertFalse(msg_data["is_delivered"])
        self.assertFalse(msg_data["is_read"])

        # 2. Bob polls app / opens conversations list (hasn't opened Alice's thread yet) -> Delivered (Double tick)
        self.assertEqual(self.client_bob.get("/api/chats/conversations/").status_code, 200)
        alice_check1 = self.client_alice.get(f"/api/chats/conversations/{convo.id}/messages/").json()["data"][0]
        self.assertTrue(alice_check1["is_delivered"])
        self.assertFalse(alice_check1["is_read"])

        # 3. Bob opens the conversation thread -> Read (Blue double tick)
        self.assertEqual(self.client_bob.get(f"/api/chats/conversations/{convo.id}/messages/").status_code, 200)
        alice_check2 = self.client_alice.get(f"/api/chats/conversations/{convo.id}/messages/").json()["data"][0]
        self.assertTrue(alice_check2["is_delivered"])
        self.assertTrue(alice_check2["is_read"])
