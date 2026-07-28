import json
from django.shortcuts import render
from django.http import JsonResponse
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.views.decorators.csrf import ensure_csrf_cookie
from django.contrib.auth.decorators import login_required
from django.db.utils import IntegrityError
from django.db.models import Q
from .models import Profile, Post, Comment, Like, Follow

# --- Helpers for JSON serialization ---

def serialize_profile(user, current_user=None):
    profile = user.profile
    is_following = False
    if current_user and current_user.is_authenticated:
        is_following = Follow.objects.filter(follower=current_user, following=user).exists()
    
    return {
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'bio': profile.bio,
        'avatar_url': profile.avatar_url or f"https://api.dicebear.com/7.x/adventurer/svg?seed={user.username}",
        'date_joined': user.date_joined.isoformat(),
        'followers_count': user.followers.count(),
        'following_count': user.following.count(),
        'posts_count': user.posts.count(),
        'is_following': is_following,
    }

def serialize_post(post, current_user=None):
    is_liked = False
    if current_user and current_user.is_authenticated:
        is_liked = Like.objects.filter(user=current_user, post=post).exists()
        
    return {
        'id': post.id,
        'content': post.content,
        'image_url': post.image_url,
        'created_at': post.created_at.isoformat(),
        'likes_count': post.likes_count,
        'comments_count': post.comments_count,
        'is_liked': is_liked,
        'author': {
            'username': post.author.username,
            'avatar_url': post.author.profile.avatar_url or f"https://api.dicebear.com/7.x/adventurer/svg?seed={post.author.username}",
        }
    }

def serialize_comment(comment):
    return {
        'id': comment.id,
        'content': comment.content,
        'created_at': comment.created_at.isoformat(),
        'author': {
            'username': comment.author.username,
            'avatar_url': comment.author.profile.avatar_url or f"https://api.dicebear.com/7.x/adventurer/svg?seed={comment.author.username}",
        }
    }

# --- HTML Views ---

@ensure_csrf_cookie
def index(request):
    """Serves the single-page application HTML template."""
    return render(request, 'social_app/index.html')

# --- Authentication API Endpoints ---

def api_register(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'POST method required'}, status=405)
    
    try:
        data = json.loads(request.body)
        username = data.get('username')
        email = data.get('email')
        password = data.get('password')
        bio = data.get('bio', '')
        avatar_url = data.get('avatar_url', '')

        if not username or not password or not email:
            return JsonResponse({'error': 'Username, email, and password are required.'}, status=400)

        if User.objects.filter(username=username).exists():
            return JsonResponse({'error': 'Username already exists.'}, status=400)

        if User.objects.filter(email=email).exists():
            return JsonResponse({'error': 'Email already registered.'}, status=400)

        # Create user
        user = User.objects.create_user(username=username, email=email, password=password)
        
        # Profile is created automatically by signal, now update fields
        profile = user.profile
        profile.bio = bio
        profile.avatar_url = avatar_url
        profile.save()

        # Log user in
        login(request, user)

        return JsonResponse({
            'message': 'Registration successful.',
            'user': serialize_profile(user, user)
        }, status=201)

    except json.JSONDecodeError:
        return JsonResponse({'error': 'Invalid JSON format.'}, status=400)
    except Exception as e:
        return JsonResponse({'error': str(e)}, status=500)


def api_login(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'POST method required'}, status=405)
    
    try:
        data = json.loads(request.body)
        username = data.get('username')
        password = data.get('password')

        if not username or not password:
            return JsonResponse({'error': 'Username and password are required.'}, status=400)

        user = authenticate(request, username=username, password=password)
        if user is not None:
            login(request, user)
            return JsonResponse({
                'message': 'Login successful.',
                'user': serialize_profile(user, user)
            })
        else:
            return JsonResponse({'error': 'Invalid username or password.'}, status=401)

    except json.JSONDecodeError:
        return JsonResponse({'error': 'Invalid JSON format.'}, status=400)


def api_logout(request):
    if request.method in ['POST', 'GET']:
        logout(request)
        return JsonResponse({'message': 'Logged out successfully.'})
    return JsonResponse({'error': 'Method not allowed'}, status=405)


def api_me(request):
    if not request.user.is_authenticated:
        return JsonResponse({'user': None})
    
    return JsonResponse({'user': serialize_profile(request.user, request.user)})


# --- Profile API Endpoints ---

def api_user_detail(request, username):
    try:
        user = User.objects.get(username=username)
        # Fetch this user's posts
        posts = Post.objects.filter(author=user)
        posts_serialized = [serialize_post(post, request.user) for post in posts]
        
        return JsonResponse({
            'profile': serialize_profile(user, request.user),
            'posts': posts_serialized
        })
    except User.DoesNotExist:
        return JsonResponse({'error': 'User not found.'}, status=404)


@login_required
def api_update_profile(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'POST method required'}, status=405)
    
    try:
        data = json.loads(request.body)
        user = request.user
        profile = user.profile

        profile.bio = data.get('bio', profile.bio)
        profile.avatar_url = data.get('avatar_url', profile.avatar_url)
        profile.save()

        # Also support updating email
        email = data.get('email')
        if email and email != user.email:
            if User.objects.filter(email=email).exclude(id=user.id).exists():
                return JsonResponse({'error': 'Email already in use.'}, status=400)
            user.email = email
            user.save()

        return JsonResponse({
            'message': 'Profile updated successfully.',
            'user': serialize_profile(user, user)
        })
    except json.JSONDecodeError:
        return JsonResponse({'error': 'Invalid JSON format.'}, status=400)


def api_users_list(request):
    """Returns lists of users. Can filter to find recommendations (users not followed yet)."""
    if request.user.is_authenticated:
        # Exclude self and users already followed
        following_ids = Follow.objects.filter(follower=request.user).values_list('following_id', flat=True)
        recommended_users = User.objects.exclude(id=request.user.id).exclude(id__in=following_ids)[:5]
    else:
        recommended_users = User.objects.all()[:5]

    return JsonResponse({
        'users': [serialize_profile(user, request.user) for user in recommended_users]
    })


@login_required
def api_follow_user(request, username):
    if request.method != 'POST':
        return JsonResponse({'error': 'POST method required'}, status=405)
    
    try:
        user_to_follow = User.objects.get(username=username)
        if user_to_follow == request.user:
            return JsonResponse({'error': 'You cannot follow yourself.'}, status=400)

        follow_relation = Follow.objects.filter(follower=request.user, following=user_to_follow)

        if follow_relation.exists():
            follow_relation.delete()
            is_following = False
            message = f"Unfollowed {username}."
        else:
            Follow.objects.create(follower=request.user, following=user_to_follow)
            is_following = True
            message = f"Followed {username}."

        return JsonResponse({
            'message': message,
            'is_following': is_following,
            'followers_count': user_to_follow.followers.count(),
            'following_count': user_to_follow.following.count()
        })

    except User.DoesNotExist:
        return JsonResponse({'error': 'User not found.'}, status=404)


# --- Posts API Endpoints ---

def api_posts(request):
    if request.method == 'GET':
        feed_type = request.GET.get('feed', 'global')
        
        if feed_type == 'following' and request.user.is_authenticated:
            # Show posts only from users the logged-in user follows
            following_ids = Follow.objects.filter(follower=request.user).values_list('following_id', flat=True)
            # Include user's own posts in the feed too
            posts = Post.objects.filter(Q(author_id__in=following_ids) | Q(author=request.user))
        else:
            # Show all posts
            posts = Post.objects.all()

        posts_serialized = [serialize_post(post, request.user) for post in posts]
        return JsonResponse({'posts': posts_serialized})

    elif request.method == 'POST':
        if not request.user.is_authenticated:
            return JsonResponse({'error': 'Authentication required.'}, status=401)
        
        try:
            data = json.loads(request.body)
            content = data.get('content')
            image_url = data.get('image_url', '')

            if not content:
                return JsonResponse({'error': 'Post content cannot be empty.'}, status=400)

            post = Post.objects.create(author=request.user, content=content, image_url=image_url)
            return JsonResponse({
                'message': 'Post created successfully.',
                'post': serialize_post(post, request.user)
            }, status=201)

        except json.JSONDecodeError:
            return JsonResponse({'error': 'Invalid JSON format.'}, status=400)

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@login_required
def api_like_post(request, post_id):
    if request.method != 'POST':
        return JsonResponse({'error': 'POST method required'}, status=405)
    
    try:
        post = Post.objects.get(id=post_id)
        like_relation = Like.objects.filter(user=request.user, post=post)

        if like_relation.exists():
            like_relation.delete()
            is_liked = False
            message = 'Post unliked.'
        else:
            Like.objects.create(user=request.user, post=post)
            is_liked = True
            message = 'Post liked.'

        return JsonResponse({
            'message': message,
            'is_liked': is_liked,
            'likes_count': post.likes_count
        })

    except Post.DoesNotExist:
        return JsonResponse({'error': 'Post not found.'}, status=404)


# --- Comments API Endpoints ---

def api_comments(request, post_id):
    try:
        post = Post.objects.get(id=post_id)
    except Post.DoesNotExist:
        return JsonResponse({'error': 'Post not found.'}, status=404)

    if request.method == 'GET':
        comments = post.comments.all()
        comments_serialized = [serialize_comment(comment) for comment in comments]
        return JsonResponse({'comments': comments_serialized})

    elif request.method == 'POST':
        if not request.user.is_authenticated:
            return JsonResponse({'error': 'Authentication required.'}, status=401)

        try:
            data = json.loads(request.body)
            content = data.get('content')

            if not content:
                return JsonResponse({'error': 'Comment content cannot be empty.'}, status=400)

            comment = Comment.objects.create(post=post, author=request.user, content=content)
            return JsonResponse({
                'message': 'Comment added successfully.',
                'comment': serialize_comment(comment)
            }, status=201)

        except json.JSONDecodeError:
            return JsonResponse({'error': 'Invalid JSON format.'}, status=400)

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@login_required
def api_delete_post(request, post_id):
    if request.method != 'POST':
        return JsonResponse({'error': 'POST method required'}, status=405)
    
    try:
        post = Post.objects.get(id=post_id)
        if post.author != request.user:
            return JsonResponse({'error': 'You do not have permission to delete this post.'}, status=403)
        
        post.delete()
        return JsonResponse({'message': 'Post deleted successfully.'})
    except Post.DoesNotExist:
        return JsonResponse({'error': 'Post not found.'}, status=404)
