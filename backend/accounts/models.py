from datetime import timedelta
from django.db import models
from django.contrib.auth.models import User
from django.conf import settings
from django.utils import timezone


class Profile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    bio = models.TextField(blank=True, default="")
    location = models.CharField(max_length=100, blank=True, default="")
    profileimg = models.ImageField(upload_to="profile_images/", default="blank-profile-picture.png", blank=True)
    face_image = models.ImageField(upload_to="user_faces/", null=True, blank=True)
    face_encoding = models.BinaryField(null=True, blank=True)
    is_face_login_enabled = models.BooleanField(default=False)
    is_private = models.BooleanField(default=False)
    phone_number = models.CharField(max_length=20, blank=True, null=True, unique=True)
    last_active = models.DateTimeField(null=True, blank=True)
    
    def __str__(self):
        return self.user.username


def touch_user_activity(user, offset_seconds=0):
    """Updates the user's Profile.last_active timestamp cleanly without creating extra queries if authenticated."""
    if not user or not getattr(user, "is_authenticated", False):
        return
    ts = timezone.now() + timedelta(seconds=offset_seconds)
    updated = Profile.objects.filter(user=user).update(last_active=ts)
    if not updated:
        Profile.objects.get_or_create(user=user, defaults={"last_active": ts})


class Follow(models.Model):
    STATUS_CHOICES = (
        ('pending', 'Pending'),
        ('accepted', 'Accepted'),
    )
    follower = models.ForeignKey(User, related_name='following_set', on_delete=models.CASCADE)
    following = models.ForeignKey(User, related_name='follower_set', on_delete=models.CASCADE)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['follower', 'following'],
                name='unique_followers'
            ),
            models.CheckConstraint(
                check=~models.Q(follower=models.F("following")),
                name="prevent_self_follow"
            ),
        ]

    def __str__(self):
        return f"{self.follower.username} follows {self.following.username} ({self.status})"


class Post(models.Model):
    author = models.ForeignKey(User, related_name='posts', on_delete=models.CASCADE)
    caption = models.TextField(blank=True, default="")
    image = models.ImageField(upload_to='posts/images/', blank=True, null=True)
    video = models.FileField(upload_to='posts/videos/', blank=True, null=True)
    video_duration = models.FloatField(default=0.0)
    audio = models.FileField(upload_to='posts/audio/', blank=True, null=True)
    audio_name = models.CharField(max_length=120, blank=True, default="")
    audio_start = models.FloatField(default=0.0)
    audio_duration = models.FloatField(default=35.0)
    likes = models.ManyToManyField(User, related_name='liked_post', blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Post by {self.author.username} at {self.created_at}"


class PostImage(models.Model):
    post = models.ForeignKey(Post, related_name='images', on_delete=models.CASCADE)
    image = models.ImageField(upload_to='posts/images/')
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Image for Post {self.post.id}"


class Comment(models.Model):
    post = models.ForeignKey(Post, related_name='comments', on_delete=models.CASCADE)
    user = models.ForeignKey(User, related_name='user_comments', on_delete=models.CASCADE)
    parent = models.ForeignKey(
        'self', null=True, blank=True, related_name='replies', on_delete=models.CASCADE
    )
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f"{self.user.username} on post {self.post.id}: {self.text[:30]}"


def default_story_expiry():
    return timezone.now() + timedelta(hours=24)


class Story(models.Model):
    author = models.ForeignKey(User, related_name='stories', on_delete=models.CASCADE)
    image = models.ImageField(upload_to='stories/images/', blank=True, null=True)
    audio = models.FileField(upload_to='stories/audio/', blank=True, null=True)
    audio_name = models.CharField(max_length=120, blank=True, default="")
    audio_start = models.FloatField(default=0.0)
    audio_duration = models.FloatField(default=35.0)
    text = models.CharField(max_length=200, blank=True, default="")
    gradient_id = models.CharField(max_length=40, blank=True, default="teal-emerald")
    viewers = models.ManyToManyField(User, related_name='viewed_stories', blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(default=default_story_expiry)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f"Story by {self.author.username} (expires {self.expires_at})"
