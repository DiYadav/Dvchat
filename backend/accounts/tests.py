from datetime import timedelta
import io
from PIL import Image
from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from .models import Follow, Profile, Story


def make_test_image_file(name="story.png"):
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), color=(20, 184, 166)).save(buf, format="PNG")
    buf.seek(0)
    return SimpleUploadedFile(name, buf.read(), content_type="image/png")


class StoryAPITests(TestCase):
    def setUp(self):
        self.alice = User.objects.create_user(username="alice_story", password="password123")
        self.bob = User.objects.create_user(username="bob_story", password="password123")
        self.charlie = User.objects.create_user(username="charlie_story", password="password123")
        Profile.objects.get_or_create(user=self.alice)
        Profile.objects.get_or_create(user=self.bob)
        Profile.objects.get_or_create(user=self.charlie)

        self.client_alice = APIClient()
        self.client_bob = APIClient()
        self.client_charlie = APIClient()
        self.client_alice.force_authenticate(user=self.alice)
        self.client_bob.force_authenticate(user=self.bob)
        self.client_charlie.force_authenticate(user=self.charlie)

    def test_story_create_visibility_24h_expiry_view_and_delete(self):
        # Bob follows Alice (accepted); Charlie has only a pending follow to Alice
        Follow.objects.create(follower=self.bob, following=self.alice, status="accepted")
        Follow.objects.create(follower=self.charlie, following=self.alice, status="pending")

        # Alice creates a text story
        create_res = self.client_alice.post(
            "/api/accounts/stories/",
            {"text": "Hello 24h world!", "gradient_id": "rose-amber"},
            format="json",
        )
        self.assertEqual(create_res.status_code, 201)
        story_id = create_res.json()["data"]["id"]

        # Alice sees her own story as is_own=True
        alice_feed = self.client_alice.get("/api/accounts/stories/").json()["data"]
        self.assertEqual(len(alice_feed), 1)
        self.assertTrue(alice_feed[0]["is_own"])
        self.assertEqual(alice_feed[0]["stories"][0]["text"], "Hello 24h world!")

        # Bob (accepted follower) sees Alice's story as unseen
        bob_feed = self.client_bob.get("/api/accounts/stories/").json()["data"]
        self.assertEqual(len(bob_feed), 1)
        self.assertFalse(bob_feed[0]["is_own"])
        self.assertFalse(bob_feed[0]["stories"][0]["is_viewed"])

        # Charlie (pending follower) does NOT see Alice's story and cannot mark it viewed
        charlie_feed = self.client_charlie.get("/api/accounts/stories/").json()["data"]
        self.assertEqual(len(charlie_feed), 0)
        self.assertEqual(self.client_charlie.post(f"/api/accounts/stories/{story_id}/view/").status_code, 403)

        # Bob views Alice's story -> viewers_count increments and is_viewed becomes True
        view_res = self.client_bob.post(f"/api/accounts/stories/{story_id}/view/")
        self.assertEqual(view_res.status_code, 200)
        self.assertEqual(view_res.json()["data"]["viewers_count"], 1)
        bob_feed_after = self.client_bob.get("/api/accounts/stories/").json()["data"]
        self.assertTrue(bob_feed_after[0]["stories"][0]["is_viewed"])

        # Bob cannot delete Alice's story
        self.assertEqual(self.client_bob.delete(f"/api/accounts/stories/{story_id}/").status_code, 403)

        # Expired story (> 24h) is pruned and no longer returned
        expired_story = Story.objects.create(
            author=self.alice,
            text="Old story",
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        alice_feed_after = self.client_alice.get("/api/accounts/stories/").json()["data"]
        returned_ids = [s["id"] for s in alice_feed_after[0]["stories"]]
        self.assertNotIn(expired_story.id, returned_ids)
        self.assertFalse(Story.objects.filter(id=expired_story.id).exists())

        # Alice can delete her own active story
        self.assertEqual(self.client_alice.delete(f"/api/accounts/stories/{story_id}/").status_code, 200)
        self.assertEqual(len(self.client_alice.get("/api/accounts/stories/").json()["data"]), 0)

    def test_image_story_with_music_enforces_35_second_max(self):
        image = make_test_image_file()
        audio = SimpleUploadedFile("fav_song.mp3", b"ID3fake-mp3-bytes", content_type="audio/mpeg")

        # Duration > 35s must be rejected
        bad_res = self.client_alice.post(
            "/api/accounts/stories/",
            {
                "image": image,
                "audio": audio,
                "audio_start": 10,
                "audio_duration": 45,
                "text": "Too long",
            },
            format="multipart",
        )
        self.assertEqual(bad_res.status_code, 400)

        # Valid 35s clip succeeds and returns audio metadata
        image2 = make_test_image_file("story2.png")
        audio2 = SimpleUploadedFile("my_track.mp3", b"ID3fake-mp3-bytes", content_type="audio/mpeg")
        ok_res = self.client_alice.post(
            "/api/accounts/stories/",
            {
                "image": image2,
                "audio": audio2,
                "audio_name": "Favorite Track",
                "audio_start": 15.5,
                "audio_duration": 35,
                "text": "Vibes",
            },
            format="multipart",
        )
        self.assertEqual(ok_res.status_code, 201)
        data = ok_res.json()["data"]
        self.assertIsNotNone(data["audio"])
        self.assertEqual(data["audio_name"], "Favorite Track")
        self.assertEqual(data["audio_start"], 15.5)
        self.assertEqual(data["audio_duration"], 35.0)

        # Clean up uploaded test files
        self.client_alice.delete(f"/api/accounts/stories/{data['id']}/")

    def test_post_image_with_music_and_35s_video(self):
        # 1. Image post with 35s music succeeds; >35s fails
        img = make_test_image_file("post.png")
        bad_audio = SimpleUploadedFile("long.mp3", b"ID3fake-mp3-bytes", content_type="audio/mpeg")
        bad_res = self.client_alice.post(
            "/api/accounts/posts/",
            {"caption": "Music", "image": img, "audio": bad_audio, "audio_duration": 40},
            format="multipart",
        )
        self.assertEqual(bad_res.status_code, 400)

        img2 = make_test_image_file("post2.png")
        good_audio = SimpleUploadedFile("clip.mp3", b"ID3fake-mp3-bytes", content_type="audio/mpeg")
        ok_res = self.client_alice.post(
            "/api/accounts/posts/",
            {
                "caption": "Photo with song",
                "image": img2,
                "audio": good_audio,
                "audio_name": "Summer Song",
                "audio_start": 12.0,
                "audio_duration": 35.0,
            },
            format="multipart",
        )
        self.assertEqual(ok_res.status_code, 201)
        post_data = ok_res.json()["data"]
        self.assertIsNotNone(post_data["audio"])
        self.assertEqual(post_data["audio_name"], "Summer Song")
        self.assertEqual(post_data["audio_duration"], 35.0)
        self.client_alice.delete(f"/api/accounts/posts/{post_data['id']}/")

        # 2. Video post rejects >35s and accepts <=35s
        bad_video = SimpleUploadedFile("long.mp4", b"\x00\x00\x00\x18ftypmp42", content_type="video/mp4")
        bad_vid_res = self.client_alice.post(
            "/api/accounts/posts/",
            {"caption": "Too long vid", "video": bad_video, "video_duration": 42},
            format="multipart",
        )
        self.assertEqual(bad_vid_res.status_code, 400)

        good_video = SimpleUploadedFile("clip.mp4", b"\x00\x00\x00\x18ftypmp42", content_type="video/mp4")
        ok_vid_res = self.client_alice.post(
            "/api/accounts/posts/",
            {"caption": "Short reel", "video": good_video, "video_duration": 30},
            format="multipart",
        )
        self.assertEqual(ok_vid_res.status_code, 201)
        vid_data = ok_vid_res.json()["data"]
        self.assertIsNotNone(vid_data["video"])
        self.assertEqual(vid_data["video_duration"], 30.0)
        self.client_alice.delete(f"/api/accounts/posts/{vid_data['id']}/")
