from django.urls import path
from . import views

app_name = 'social_app'

urlpatterns = [
    # Main Page View
    path('', views.index, name='index'),

    # API Endpoints
    path('api/auth/register/', views.api_register, name='api_register'),
    path('api/auth/login/', views.api_login, name='api_login'),
    path('api/auth/logout/', views.api_logout, name='api_logout'),
    path('api/auth/me/', views.api_me, name='api_me'),
    path('api/profile/update/', views.api_update_profile, name='api_update_profile'),
    path('api/users/', views.api_users_list, name='api_users_list'),
    path('api/users/<str:username>/', views.api_user_detail, name='api_user_detail'),
    path('api/users/<str:username>/follow/', views.api_follow_user, name='api_follow_user'),
    path('api/posts/', views.api_posts, name='api_posts'),
    path('api/posts/<int:post_id>/like/', views.api_like_post, name='api_like_post'),
    path('api/posts/<int:post_id>/comments/', views.api_comments, name='api_comments'),
    path('api/posts/<int:post_id>/delete/', views.api_delete_post, name='api_delete_post'),
]
