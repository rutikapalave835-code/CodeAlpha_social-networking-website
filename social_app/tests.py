import json
from django.test import TestCase, Client
from django.contrib.auth.models import User
from django.urls import reverse
from .models import Profile, Post, Comment, Like, Follow

class SocialMediaTests(TestCase):
    def setUp(self):
        self.client = Client()
        # Create test users
        self.user1 = User.objects.create_user(username='alice', email='alice@example.com', password='password123')
        self.user2 = User.objects.create_user(username='bob', email='bob@example.com', password='password123')
        
        # Profile fields update
        self.user1.profile.bio = "Alice's space bio"
        self.user1.profile.save()
        self.user2.profile.bio = "Bob's cosmic bio"
        self.user2.profile.save()

        # Create a test post by user2
        self.post = Post.objects.create(author=self.user2, content="Hello space! This is Bob's first post.")

    def test_user_registration(self):
        response = self.client.post(
            reverse('social_app:api_register'),
            data=json.dumps({
                'username': 'charlie',
                'email': 'charlie@example.com',
                'password': 'password123',
                'bio': 'Charlie in the house',
                'avatar_url': ''
            }),
            content_type='application/json'
        )
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.content)
        self.assertEqual(data['user']['username'], 'charlie')
        self.assertTrue(User.objects.filter(username='charlie').exists())

    def test_user_login(self):
        response = self.client.post(
            reverse('social_app:api_login'),
            data=json.dumps({
                'username': 'alice',
                'password': 'password123'
            }),
            content_type='application/json'
        )
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(data['user']['username'], 'alice')

    def test_create_post(self):
        # Authenticate user1
        self.client.login(username='alice', password='password123')
        
        response = self.client.post(
            reverse('social_app:api_posts'),
            data=json.dumps({
                'content': 'Alice posting from outer space!',
                'image_url': 'http://example.com/nebula.jpg'
            }),
            content_type='application/json'
        )
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.content)
        self.assertEqual(data['post']['content'], 'Alice posting from outer space!')
        self.assertEqual(data['post']['image_url'], 'http://example.com/nebula.jpg')
        self.assertEqual(Post.objects.filter(author=self.user1).count(), 1)

    def test_like_post(self):
        # Authenticate user1
        self.client.login(username='alice', password='password123')

        # Like Bob's post
        response = self.client.post(reverse('social_app:api_like_post', args=[self.post.id]))
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertTrue(data['is_liked'])
        self.assertEqual(data['likes_count'], 1)
        self.assertTrue(Like.objects.filter(user=self.user1, post=self.post).exists())

        # Unlike the post
        response = self.client.post(reverse('social_app:api_like_post', args=[self.post.id]))
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertFalse(data['is_liked'])
        self.assertEqual(data['likes_count'], 0)
        self.assertFalse(Like.objects.filter(user=self.user1, post=self.post).exists())

    def test_comment_post(self):
        self.client.login(username='alice', password='password123')
        
        # Comment on Bob's post
        response = self.client.post(
            reverse('social_app:api_comments', args=[self.post.id]),
            data=json.dumps({
                'content': 'Wow Bob, great post!'
            }),
            content_type='application/json'
        )
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.content)
        self.assertEqual(data['comment']['content'], 'Wow Bob, great post!')
        self.assertEqual(data['comment']['author']['username'], 'alice')
        self.assertEqual(Comment.objects.filter(post=self.post).count(), 1)

    def test_follow_user(self):
        self.client.login(username='alice', password='password123')
        
        # Follow Bob
        response = self.client.post(reverse('social_app:api_follow_user', args=[self.user2.username]))
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertTrue(data['is_following'])
        self.assertEqual(data['followers_count'], 1)
        self.assertTrue(Follow.objects.filter(follower=self.user1, following=self.user2).exists())

        # Unfollow Bob
        response = self.client.post(reverse('social_app:api_follow_user', args=[self.user2.username]))
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertFalse(data['is_following'])
        self.assertEqual(data['followers_count'], 0)
        self.assertFalse(Follow.objects.filter(follower=self.user1, following=self.user2).exists())

    def test_delete_post(self):
        # Authenticate user2 (the author of self.post)
        self.client.login(username='bob', password='password123')
        
        # Delete Bob's post
        response = self.client.post(reverse('social_app:api_delete_post', args=[self.post.id]))
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Post.objects.filter(id=self.post.id).exists())
        
        # Test permission denial (Alice trying to delete Bob's post)
        post2 = Post.objects.create(author=self.user2, content="Bob's other post.")
        self.client.login(username='alice', password='password123')
        
        response = self.client.post(reverse('social_app:api_delete_post', args=[post2.id]))
        self.assertEqual(response.status_code, 403)
        self.assertTrue(Post.objects.filter(id=post2.id).exists())
