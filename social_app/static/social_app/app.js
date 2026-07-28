// ================= GLOBAL STATE =================
let currentUser = null;
let currentTab = 'feed'; // 'feed', 'explore', 'profile'
let feedScope = 'global'; // 'global', 'following'
let activeProfileUsername = null;

// ================= INITIALIZATION =================
document.addEventListener('DOMContentLoaded', () => {
    // 1. Check Authentication State
    checkAuthState();
    
    // 2. Load Public Suggestions
    loadSuggestions();

    // 3. Setup key listeners
    setupKeyListeners();
});

// Helper to get CSRF token from cookies (Standard Django secure practice)
function getCookie(name) {
    let cookieValue = null;
    if (document.cookie && document.cookie !== '') {
        const cookies = document.cookie.split(';');
        for (let i = 0; i < cookies.length; i++) {
            const cookie = cookies[i].trim();
            if (cookie.substring(0, name.length + 1) === (name + '=')) {
                cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                break;
            }
        }
    }
    return cookieValue;
}

// Authenticated API requests header helper
function getHeaders() {
    const csrftoken = getCookie('csrftoken');
    const headers = {
        'Content-Type': 'application/json',
    };
    if (csrftoken) {
        headers['X-CSRFToken'] = csrftoken;
    }
    return headers;
}

// ================= AUTHENTICATION LOGIC =================

async function checkAuthState() {
    try {
        const response = await fetch('/api/auth/me/', { headers: getHeaders() });
        const data = await response.json();
        
        if (data.user) {
            currentUser = data.user;
            updateUserUI(true);
        } else {
            currentUser = null;
            updateUserUI(false);
            // Prompt login/register for first-time visitors who aren't logged in
            showAuthModal('login');
        }
        
        // Initial page render
        switchTab(currentTab);
        
    } catch (err) {
        console.error('Error checking auth state:', err);
        showToast('Network error, please try again.', 'error');
    }
}

function updateUserUI(isLoggedIn) {
    const sidebarUserInfo = document.getElementById('sidebar-user-info');
    const sidebarAuthBtn = document.getElementById('sidebar-auth-btn');
    const feedPostCreator = document.getElementById('feed-post-creator');
    const composeBtn = document.getElementById('compose-btn');
    
    if (isLoggedIn) {
        // Sidebar Info
        sidebarUserInfo.style.display = 'flex';
        sidebarAuthBtn.style.display = 'none';
        document.getElementById('sidebar-username').innerText = currentUser.username;
        document.getElementById('sidebar-handle').innerText = `@${currentUser.username}`;
        
        const avatarUrl = currentUser.avatar_url || `https://api.dicebear.com/7.x/adventurer/svg?seed=${currentUser.username}`;
        document.getElementById('sidebar-avatar').src = avatarUrl;
        
        // Feed post creator avatar
        if (document.getElementById('creator-avatar')) {
            document.getElementById('creator-avatar').src = avatarUrl;
        }
        
        // Enable create post boxes
        if (feedPostCreator) feedPostCreator.style.display = 'block';
        if (composeBtn) composeBtn.style.display = 'inline-flex';
    } else {
        // Sidebar Info
        sidebarUserInfo.style.display = 'none';
        sidebarAuthBtn.style.display = 'block';
        
        // Disable create post boxes
        if (feedPostCreator) feedPostCreator.style.display = 'none';
        if (composeBtn) composeBtn.style.display = 'none';
    }
}

async function handleLoginSubmit(event) {
    event.preventDefault();
    const usernameInput = document.getElementById('login-username').value.trim();
    const passwordInput = document.getElementById('login-password').value;
    const errorDiv = document.getElementById('login-error');
    
    errorDiv.innerText = '';
    
    try {
        const response = await fetch('/api/auth/login/', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ username: usernameInput, password: passwordInput })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            currentUser = data.user;
            updateUserUI(true);
            closeModal('auth-modal');
            showToast(`Welcome back, @${currentUser.username}!`, 'success');
            // Reload components
            loadFeed();
            loadSuggestions();
            // Clear input fields
            document.getElementById('login-form').reset();
        } else {
            errorDiv.innerText = data.error || 'Login failed. Please try again.';
        }
    } catch (err) {
        errorDiv.innerText = 'Network error, please try again later.';
    }
}

async function handleRegisterSubmit(event) {
    event.preventDefault();
    const usernameInput = document.getElementById('reg-username').value.trim();
    const emailInput = document.getElementById('reg-email').value.trim();
    const passwordInput = document.getElementById('reg-password').value;
    const bioInput = document.getElementById('reg-bio').value.trim();
    const avatarInput = document.getElementById('reg-avatar').value.trim();
    const errorDiv = document.getElementById('register-error');
    
    errorDiv.innerText = '';
    
    // Simple validation
    if (usernameInput.length < 3) {
        errorDiv.innerText = 'Username must be at least 3 characters.';
        return;
    }
    
    try {
        const response = await fetch('/api/auth/register/', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({
                username: usernameInput,
                email: emailInput,
                password: passwordInput,
                bio: bioInput,
                avatar_url: avatarInput
            })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            currentUser = data.user;
            updateUserUI(true);
            closeModal('auth-modal');
            showToast(`Account created successfully! Welcome to Aether, @${currentUser.username}`, 'success');
            // Reload feed & recommendations
            loadFeed();
            loadSuggestions();
            // Clear forms
            document.getElementById('register-form').reset();
        } else {
            errorDiv.innerText = data.error || 'Registration failed.';
        }
    } catch (err) {
        errorDiv.innerText = 'Network error during registration.';
    }
}

async function handleLogout() {
    try {
        const response = await fetch('/api/auth/logout/', {
            method: 'POST',
            headers: getHeaders()
        });
        
        if (response.ok) {
            currentUser = null;
            updateUserUI(false);
            showToast('Logged out of Aether.', 'success');
            // Re-render feed in global mode
            setFeedScope('global');
            switchTab('feed');
            loadSuggestions();
        }
    } catch (err) {
        showToast('Error during logout.', 'error');
    }
}

// ================= NAVIGATION & ROUTING =================

function switchTab(tabName) {
    currentTab = tabName;
    
    // Update active nav styles
    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
    
    const targetNavItem = document.getElementById(`nav-${tabName}`);
    if (targetNavItem) targetNavItem.classList.add('active');
    
    // Hide all views, display target view
    document.querySelectorAll('.content-view').forEach(view => view.classList.remove('active'));
    
    if (tabName === 'feed') {
        document.getElementById('view-feed').classList.add('active');
        loadFeed();
    } else if (tabName === 'explore') {
        document.getElementById('view-feed').classList.add('active');
        // Explore is just a global feed view with a specific look, let's reset feed scope to global
        setFeedScope('global');
        loadFeed();
    } else if (tabName === 'profile') {
        document.getElementById('view-profile').classList.add('active');
        if (currentUser) {
            loadProfile(currentUser.username);
        } else {
            showToast('Sign in to view your profile.', 'error');
            showAuthModal('login');
            // Fall back to feed
            switchTab('feed');
        }
    }
}

function setFeedScope(scope) {
    if (scope === 'following' && !currentUser) {
        showToast('Sign in to view posts from users you follow.', 'error');
        showAuthModal('login');
        return;
    }
    
    feedScope = scope;
    
    document.querySelectorAll('.feed-tab').forEach(tab => tab.classList.remove('active'));
    if (scope === 'global') {
        document.getElementById('feed-tab-global').classList.add('active');
    } else {
        document.getElementById('feed-tab-following').classList.add('active');
    }
    
    loadFeed();
}

// ================= MODAL MANAGERS =================

function showAuthModal(tab) {
    document.getElementById('auth-modal').style.display = 'flex';
    toggleAuthTab(tab);
}

function toggleAuthTab(tab) {
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const loginTabBtn = document.getElementById('tab-login-btn');
    const regTabBtn = document.getElementById('tab-register-btn');
    
    if (tab === 'login') {
        loginForm.classList.add('active');
        registerForm.classList.remove('active');
        loginTabBtn.classList.add('active');
        regTabBtn.classList.remove('active');
    } else {
        loginForm.classList.remove('active');
        registerForm.classList.add('active');
        loginTabBtn.classList.remove('active');
        regTabBtn.classList.add('active');
    }
    
    // Clear errors
    document.getElementById('login-error').innerText = '';
    document.getElementById('register-error').innerText = '';
}

function openComposeModal() {
    if (!currentUser) {
        showToast('Sign in to create a post.', 'error');
        showAuthModal('login');
        return;
    }
    document.getElementById('compose-modal').style.display = 'flex';
}

function openEditProfileModal() {
    if (!currentUser) return;
    document.getElementById('edit-profile-modal').style.display = 'flex';
    document.getElementById('edit-bio').value = currentUser.bio;
    document.getElementById('edit-avatar').value = currentUser.avatar_url;
}

function closeModal(modalId) {
    document.getElementById(modalId).style.display = 'none';
}

function setupKeyListeners() {
    // Close modals on clicking overlay background
    document.querySelectorAll('.modal-overlay').forEach(modal => {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.style.display = 'none';
            }
        });
    });
}

// ================= COMPOSING POSTS =================

function toggleImageUrlInput() {
    const inputWrapper = document.getElementById('image-url-preview-container');
    if (inputWrapper.style.display === 'none') {
        inputWrapper.style.display = 'flex';
    } else {
        inputWrapper.style.display = 'none';
        clearImagePreview();
    }
}

function previewPostImage() {
    const url = document.getElementById('post-image-url').value.trim();
    const previewBox = document.getElementById('image-preview-box');
    const previewImg = document.getElementById('image-preview-img');
    
    if (url) {
        previewImg.src = url;
        previewBox.style.display = 'block';
    } else {
        previewBox.style.display = 'none';
    }
}

function previewModalPostImage() {
    const url = document.getElementById('modal-post-image').value.trim();
    const previewBox = document.getElementById('modal-image-preview-box');
    const previewImg = document.getElementById('modal-image-preview-img');
    
    if (url) {
        previewImg.src = url;
        previewBox.style.display = 'block';
    } else {
        previewBox.style.display = 'none';
    }
}

function clearImagePreview() {
    document.getElementById('post-image-url').value = '';
    document.getElementById('image-preview-box').style.display = 'none';
}

async function submitNewPost(textId, imageId, context) {
    const textContent = document.getElementById(textId).value.trim();
    const imageUrl = document.getElementById(imageId).value.trim();
    
    if (!textContent) {
        showToast('Please type some content first!', 'error');
        return;
    }
    
    try {
        const response = await fetch('/api/posts/', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ content: textContent, image_url: imageUrl })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            showToast('Your post has been broadcasted to the stars!', 'success');
            
            // Reset input values
            document.getElementById(textId).value = '';
            document.getElementById(imageId).value = '';
            
            if (context === 'feed') {
                clearImagePreview();
                const imageInputWrapper = document.getElementById('image-url-preview-container');
                if (imageInputWrapper) imageInputWrapper.style.display = 'none';
            } else if (context === 'modal') {
                closeModal('compose-modal');
                document.getElementById('modal-image-preview-box').style.display = 'none';
            }
            
            // Reload feed dynamically
            loadFeed();
            
            // If active view is profile and it's our profile, reload profile posts count & list
            if (currentTab === 'profile' && activeProfileUsername === currentUser.username) {
                loadProfile(currentUser.username);
            }
        } else {
            showToast(data.error || 'Failed to post.', 'error');
        }
    } catch (err) {
        showToast('Network error, please try again.', 'error');
    }
}

// ================= DATA LOADING & RENDERING =================

async function loadFeed() {
    const postsContainer = document.getElementById('posts-container');
    if (!postsContainer) return;
    
    // Show spinner
    postsContainer.innerHTML = `
        <div class="loading-state">
            <div class="spinner"></div>
            <p>Aligning stars...</p>
        </div>
    `;
    
    try {
        const response = await fetch(`/api/posts/?feed=${feedScope}`, { headers: getHeaders() });
        const data = await response.json();
        
        if (response.ok) {
            renderPostsList(data.posts, postsContainer);
        } else {
            postsContainer.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><p>Failed to load feed: ${data.error}</p></div>`;
        }
    } catch (err) {
        postsContainer.innerHTML = `<div class="empty-state"><i class="fa-solid fa-wifi"></i><p>Network offline. Check connection.</p></div>`;
    }
}

function renderPostsList(posts, containerElement) {
    if (!posts || posts.length === 0) {
        containerElement.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-ring"></i>
                <p>No vibes found in this region of space yet.</p>
            </div>
        `;
        return;
    }
    
    containerElement.innerHTML = '';
    
    posts.forEach(post => {
        const postCard = document.createElement('article');
        postCard.className = 'post-card';
        postCard.id = `post-card-${post.id}`;
        
        const avatarUrl = post.author.avatar_url || `https://api.dicebear.com/7.x/adventurer/svg?seed=${post.author.username}`;
        
        // Check if liked
        const likedClass = post.is_liked ? 'liked' : '';
        const heartIcon = post.is_liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
        
        // Optional image rendering
        let postImageHTML = '';
        if (post.image_url) {
            postImageHTML = `
                <div class="post-image">
                    <img src="${post.image_url}" alt="Post attachment" onerror="this.parentElement.style.display='none'">
                </div>
            `;
        }
        
        postCard.innerHTML = `
            <div class="creator-avatar-container">
                <img src="${avatarUrl}" alt="Avatar" class="avatar user-avatar" onclick="viewProfileFromElement('${post.author.username}')" style="cursor: pointer;">
            </div>
            <div class="post-main">
                <div class="post-header">
                    <span class="author-name" onclick="viewProfileFromElement('${post.author.username}')">${post.author.username}</span>
                    <span class="author-handle" onclick="viewProfileFromElement('${post.author.username}')">@${post.author.username}</span>
                    <span class="post-time">${formatDate(post.created_at)}</span>
                    ${currentUser && currentUser.username === post.author.username ? `
                        <button class="btn-delete-post" onclick="deletePost(${post.id})" title="Delete post">
                            <i class="fa-regular fa-trash-can"></i>
                        </button>
                    ` : ''}
                </div>
                <div class="post-body">
                    ${escapeHTML(post.content)}
                </div>
                ${postImageHTML}
                
                <div class="post-footer">
                    <button class="btn-post-action ${likedClass}" id="like-btn-${post.id}" onclick="toggleLike(${post.id})">
                        <i class="${heartIcon}"></i>
                        <span id="like-count-${post.id}">${post.likes_count}</span>
                    </button>
                    <button class="btn-post-action" onclick="toggleComments(${post.id})">
                        <i class="fa-regular fa-comment"></i>
                        <span>${post.comments_count}</span>
                    </button>
                </div>
                
                <!-- Comment Container (hidden by default) -->
                <div class="comments-section" id="comments-section-${post.id}" style="display: none;">
                    <div class="comment-input-area">
                        <input type="text" id="comment-input-${post.id}" placeholder="Write a reply...">
                        <button class="btn btn-primary" onclick="submitComment(${post.id})">Reply</button>
                    </div>
                    <div class="comments-list" id="comments-list-${post.id}">
                        <!-- Comments load dynamically -->
                    </div>
                </div>
            </div>
        `;
        
        containerElement.appendChild(postCard);
    });
}

// ================= LIKING POSTS =================

async function toggleLike(postId) {
    if (!currentUser) {
        showToast('Please sign in to like posts.', 'error');
        showAuthModal('login');
        return;
    }
    
    try {
        const response = await fetch(`/api/posts/${postId}/like/`, {
            method: 'POST',
            headers: getHeaders()
        });
        const data = await response.json();
        
        if (response.ok) {
            const likeBtn = document.getElementById(`like-btn-${postId}`);
            const likeCount = document.getElementById(`like-count-${postId}`);
            const icon = likeBtn.querySelector('i');
            
            likeCount.innerText = data.likes_count;
            
            if (data.is_liked) {
                likeBtn.classList.add('liked');
                icon.className = 'fa-solid fa-heart';
                showToast('Post added to your favorites.', 'success');
            } else {
                likeBtn.classList.remove('liked');
                icon.className = 'fa-regular fa-heart';
            }
        } else {
            showToast(data.error || 'Failed to update like status.', 'error');
        }
    } catch (err) {
        showToast('Network error, please try again.', 'error');
    }
}

// ================= COMMENTS LOGIC =================

async function toggleComments(postId) {
    const commentsSec = document.getElementById(`comments-section-${postId}`);
    
    if (commentsSec.style.display === 'none') {
        commentsSec.style.display = 'block';
        loadComments(postId);
    } else {
        commentsSec.style.display = 'none';
    }
}

async function loadComments(postId) {
    const commentsList = document.getElementById(`comments-list-${postId}`);
    commentsList.innerHTML = `<div class="loading-state-small"><div class="spinner-small"></div></div>`;
    
    try {
        const response = await fetch(`/api/posts/${postId}/comments/`, { headers: getHeaders() });
        const data = await response.json();
        
        if (response.ok) {
            renderCommentsList(data.comments, commentsList);
        } else {
            commentsList.innerHTML = `<p style="color: var(--danger); font-size: 0.85rem;">Failed to load comments</p>`;
        }
    } catch (err) {
        commentsList.innerHTML = `<p style="color: var(--text-muted); font-size: 0.85rem;">Offline</p>`;
    }
}

function renderCommentsList(comments, container) {
    if (!comments || comments.length === 0) {
        container.innerHTML = `<p style="color: var(--text-muted); font-size: 0.85rem; padding: 0.5rem 0;">No comments yet. Start the conversation!</p>`;
        return;
    }
    
    container.innerHTML = '';
    
    comments.forEach(comment => {
        const commentItem = document.createElement('div');
        commentItem.className = 'comment-item';
        
        const avatarUrl = comment.author.avatar_url || `https://api.dicebear.com/7.x/adventurer/svg?seed=${comment.author.username}`;
        
        commentItem.innerHTML = `
            <img src="${avatarUrl}" alt="Avatar" class="avatar user-avatar" style="width: 28px; height: 28px; cursor:pointer;" onclick="viewProfileFromElement('${comment.author.username}')">
            <div class="comment-main">
                <div class="comment-author-info">
                    <span class="comment-author-name" style="cursor:pointer;" onclick="viewProfileFromElement('${comment.author.username}')">${comment.author.username}</span>
                    <span class="comment-time">${formatDate(comment.created_at)}</span>
                </div>
                <div class="comment-text">
                    ${escapeHTML(comment.content)}
                </div>
            </div>
        `;
        
        container.appendChild(commentItem);
    });
}

async function submitComment(postId) {
    if (!currentUser) {
        showToast('Sign in to leave a reply.', 'error');
        showAuthModal('login');
        return;
    }
    
    const inputElement = document.getElementById(`comment-input-${postId}`);
    const text = inputElement.value.trim();
    
    if (!text) {
        showToast('Comment text cannot be empty.', 'error');
        return;
    }
    
    try {
        const response = await fetch(`/api/posts/${postId}/comments/`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ content: text })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            inputElement.value = '';
            showToast('Comment broadcasted.', 'success');
            // Reload comments list
            loadComments(postId);
            
            // Dynamically increment comment count on post footer
            const card = document.getElementById(`post-card-${postId}`);
            if (card) {
                const commentBtnSpan = card.querySelector('.btn-post-action:nth-child(2) span');
                if (commentBtnSpan) {
                    commentBtnSpan.innerText = parseInt(commentBtnSpan.innerText) + 1;
                }
            }
        } else {
            showToast(data.error || 'Failed to submit comment.', 'error');
        }
    } catch (err) {
        showToast('Network error, please try again.', 'error');
    }
}

// ================= USER PROFILES & FOLLOW SYSTEM =================

async function loadProfile(username) {
    activeProfileUsername = username;
    const postsContainer = document.getElementById('profile-posts-container');
    postsContainer.innerHTML = `<div class="loading-state"><div class="spinner"></div></div>`;
    
    try {
        const response = await fetch(`/api/users/${username}/`, { headers: getHeaders() });
        const data = await response.json();
        
        if (response.ok) {
            const profile = data.profile;
            
            // Render Profile Header Stats
            document.getElementById('profile-page-display-name').innerText = profile.username;
            document.getElementById('profile-page-handle').innerText = `@${profile.username}`;
            document.getElementById('profile-page-bio').innerText = profile.bio || "No bio written yet.";
            document.getElementById('profile-page-join-date').innerText = `Joined ${new Date(profile.date_joined).toLocaleDateString(undefined, {year: 'numeric', month: 'long'})}`;
            
            document.getElementById('profile-posts-count').innerText = profile.posts_count;
            document.getElementById('profile-followers-count').innerText = profile.followers_count;
            document.getElementById('profile-following-count').innerText = profile.following_count;
            
            document.getElementById('profile-page-avatar').src = profile.avatar_url || `https://api.dicebear.com/7.x/adventurer/svg?seed=${profile.username}`;
            
            // Render Action Buttons (Edit Profile or Follow)
            const actionsWrapper = document.getElementById('profile-actions');
            actionsWrapper.innerHTML = '';
            
            if (currentUser && currentUser.username === profile.username) {
                actionsWrapper.innerHTML = `
                    <button class="btn btn-outline" onclick="openEditProfileModal()">
                        <i class="fa-solid fa-pen"></i>
                        <span>Edit Profile</span>
                    </button>
                `;
            } else {
                const followText = profile.is_following ? 'Unfollow' : 'Follow';
                const followClass = profile.is_following ? 'btn-danger' : 'btn-primary';
                const followIcon = profile.is_following ? 'fa-solid fa-user-minus' : 'fa-solid fa-user-plus';
                
                actionsWrapper.innerHTML = `
                    <button class="btn ${followClass}" id="profile-follow-btn" onclick="toggleFollow('${profile.username}')">
                        <i class="${followIcon}"></i>
                        <span>${followText}</span>
                    </button>
                `;
            }
            
            // Render this user's posts
            renderPostsList(data.posts, postsContainer);
        } else {
            postsContainer.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><p>User profile not found.</p></div>`;
        }
    } catch (err) {
        postsContainer.innerHTML = `<div class="empty-state"><i class="fa-solid fa-wifi"></i><p>Error connecting to profile.</p></div>`;
    }
}

async function toggleFollow(username) {
    if (!currentUser) {
        showToast('Please sign in to follow users.', 'error');
        showAuthModal('login');
        return;
    }
    
    try {
        const response = await fetch(`/api/users/${username}/follow/`, {
            method: 'POST',
            headers: getHeaders()
        });
        const data = await response.json();
        
        if (response.ok) {
            // Update counts if currently viewing that profile
            if (activeProfileUsername === username) {
                document.getElementById('profile-followers-count').innerText = data.followers_count;
                
                const btn = document.getElementById('profile-follow-btn');
                const icon = btn.querySelector('i');
                const span = btn.querySelector('span');
                
                if (data.is_following) {
                    btn.className = 'btn btn-danger';
                    icon.className = 'fa-solid fa-user-minus';
                    span.innerText = 'Unfollow';
                    showToast(`You followed @${username}.`, 'success');
                } else {
                    btn.className = 'btn btn-primary';
                    icon.className = 'fa-solid fa-user-plus';
                    span.innerText = 'Follow';
                    showToast(`You unfollowed @${username}.`, 'success');
                }
            } else {
                // If clicked from recommendations sidebar, just refresh suggestions
                showToast(data.message, 'success');
            }
            
            // Refresh Suggestions Sidebar
            loadSuggestions();
            
        } else {
            showToast(data.error || 'Failed to update follow status.', 'error');
        }
    } catch (err) {
        showToast('Network error, please try again.', 'error');
    }
}

async function submitProfileUpdate() {
    const bioText = document.getElementById('edit-bio').value.trim();
    const avatarUrl = document.getElementById('edit-avatar').value.trim();
    const errorDiv = document.getElementById('edit-profile-error');
    errorDiv.innerText = '';
    
    try {
        const response = await fetch('/api/profile/update/', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ bio: bioText, avatar_url: avatarUrl })
        });
        const data = await response.json();
        
        if (response.ok) {
            // Update local state
            currentUser = data.user;
            closeModal('edit-profile-modal');
            showToast('Cosmic profile updated successfully!', 'success');
            
            // Refresh Header info & profile page
            updateUserUI(true);
            if (activeProfileUsername === currentUser.username) {
                loadProfile(currentUser.username);
            }
        } else {
            errorDiv.innerText = data.error || 'Failed to update profile.';
        }
    } catch (err) {
        errorDiv.innerText = 'Network error saving profile.';
    }
}

function viewProfileFromElement(username) {
    // Switch active state
    switchTab('profile');
    loadProfile(username);
}

// ================= SIDEBAR RECOMMENDATIONS =================

async function loadSuggestions() {
    const container = document.getElementById('suggestions-container');
    if (!container) return;
    
    try {
        const response = await fetch('/api/users/', { headers: getHeaders() });
        const data = await response.json();
        
        if (response.ok) {
            renderSuggestionsList(data.users, container);
        } else {
            container.innerHTML = `<p style="color:var(--text-muted); font-size: 0.8rem;">None available</p>`;
        }
    } catch (err) {
        container.innerHTML = `<p style="color:var(--text-muted); font-size: 0.8rem;">Offline</p>`;
    }
}

function renderSuggestionsList(users, container) {
    if (!users || users.length === 0) {
        container.innerHTML = `<p style="color: var(--text-muted); font-size: 0.85rem;">No cosmic suggestons currently.</p>`;
        return;
    }
    
    container.innerHTML = '';
    
    users.forEach(user => {
        const avatarUrl = user.avatar_url || `https://api.dicebear.com/7.x/adventurer/svg?seed=${user.username}`;
        
        const item = document.createElement('div');
        item.className = 'suggestion-item';
        
        // Show follow button or check
        let followBtn = '';
        if (currentUser && currentUser.username === user.username) {
            followBtn = `<span style="color:var(--text-muted); font-size:0.8rem; font-style:italic;">You</span>`;
        } else {
            followBtn = `<button class="btn btn-outline" style="padding: 0.35rem 0.75rem; font-size: 0.8rem;" onclick="toggleFollow('${user.username}')">Follow</button>`;
        }
        
        item.innerHTML = `
            <div class="suggest-profile" onclick="viewProfileFromElement('${user.username}')">
                <img src="${avatarUrl}" alt="Avatar" class="avatar user-avatar">
                <div class="suggest-details">
                    <span class="username">${user.username}</span>
                    <span class="handle">@${user.username}</span>
                </div>
            </div>
            ${followBtn}
        `;
        
        container.appendChild(item);
    });
}

// ================= TOAST SYSTEM =================

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let icon = 'fa-solid fa-circle-check';
    if (type === 'error') icon = 'fa-solid fa-triangle-exclamation';
    
    toast.innerHTML = `
        <i class="${icon}"></i>
        <span>${message}</span>
    `;
    
    container.appendChild(toast);
    
    // Automatically fade out after 4 seconds
    setTimeout(() => {
        toast.style.animation = 'fadeIn 0.3s reverse forwards';
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 4000);
}

// ================= UTILITIES =================

function autoResizeTextarea(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = textarea.scrollHeight + 'px';
}

function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

// Helper to display timestamps nicely like "3m ago", "2h ago", "July 24, 2026"
function formatDate(isoString) {
    const date = new Date(isoString);
    const now = new Date();
    const seconds = Math.floor((now - date) / 1000);
    
    if (seconds < 60) return 'just now';
    
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function handleSearch(event) {
    if (event.key === 'Enter') {
        const query = document.getElementById('search-input').value.trim();
        if (query) {
            showToast(`Searching for "${query}" across the cosmos...`, 'success');
            // search stub - could filter feed or navigate
        }
    }
}

async function deletePost(postId) {
    if (!confirm("Are you sure you want to delete this post?")) {
        return;
    }
    
    try {
        const response = await fetch(`/api/posts/${postId}/delete/`, {
            method: 'POST',
            headers: getHeaders()
        });
        const data = await response.json();
        
        if (response.ok) {
            showToast('Post deleted.', 'success');
            
            // Animate card removal
            const card = document.getElementById(`post-card-${postId}`);
            if (card) {
                card.style.transition = 'all 0.3s ease-out';
                card.style.opacity = '0';
                card.style.transform = 'translateY(20px)';
                setTimeout(() => {
                    card.remove();
                    // If we deleted from the profile feed, update the profile count
                    if (currentTab === 'profile' && activeProfileUsername === currentUser.username) {
                        loadProfile(currentUser.username);
                    }
                }, 300);
            } else {
                loadFeed();
            }
        } else {
            showToast(data.error || 'Failed to delete post.', 'error');
        }
    } catch (err) {
        showToast('Network error, please try again.', 'error');
    }
}
