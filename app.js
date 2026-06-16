/* ==========================================================================
   VLOGYDAYS CLIENT-SIDE CONTROLLER & STATE (FIREBASE + GOOGLE AUTH INTEGRATED)
   ========================================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.0.0/firebase-app.js";
import { getAuth, signInWithPopup, GoogleAuthProvider, signOut } from "https://www.gstatic.com/firebasejs/10.0.0/firebase-auth.js";
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  query,
  where,
  limit,
  onSnapshot, 
  updateDoc, 
  arrayUnion, 
  increment,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/10.0.0/firebase-firestore.js";

import {
  getStorage,
  ref,
  uploadBytesResumable,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.0.0/firebase-storage.js";

// --- Firebase Configuration ---
const rawConfig = {
  apiKey: import.meta.env?.VITE_FIREBASE_API_KEY || "AIzaSyCzww6eq8CftKB5088cvQGps8uq3a5xEbg",
  authDomain: import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN || "vlogydays-f0244.firebaseapp.com",
  projectId: import.meta.env?.VITE_FIREBASE_PROJECT_ID || "vlogydays-f0244",
  storageBucket: import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET || "vlogydays-f0244.firebasestorage.app",
  messagingSenderId: import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || "676686389203",
  appId: import.meta.env?.VITE_FIREBASE_APP_ID || "1:676686389203:web:5ec5fe7891a4dc8d939926",
  measurementId: import.meta.env?.VITE_FIREBASE_MEASUREMENT_ID || "G-SQ1HLF3X8B"
};

// Auto-trim configuration values to strip accidental trailing spaces (e.g. from Vercel env panel copy-paste)
const firebaseConfig = {};
for (const key in rawConfig) {
  if (typeof rawConfig[key] === 'string') {
    firebaseConfig[key] = rawConfig[key].trim();
  } else {
    firebaseConfig[key] = rawConfig[key];
  }
}

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const storage = getStorage(firebaseApp);

// --- Startup Firestore Connectivity Diagnostics ---
try {
  console.error("Firestore Diagnostic: Connecting using project ID:", firebaseConfig.projectId);
  const testCollection = collection(db, 'vlogs');
  const testQuery = query(testCollection, limit(1));
  getDocs(testQuery)
    .then(() => {
      console.error("Firestore Diagnostic: SUCCESS (Successfully connected to " + firebaseConfig.projectId + ")");
    })
    .catch((err) => {
      console.error("Firestore Diagnostic: FAILED for project " + firebaseConfig.projectId, {
        code: err.code,
        message: err.message,
        name: err.name,
        stack: err.stack,
        fullError: err
      });
    });
} catch (e) {
  console.error("Failed to run Firestore connectivity test: ", e);
}

// --- Global Application State ---
const state = {
  userChannel: null, // { username, channelName, bio, avatar, banner, subscribers, uploadsCount, blogsCount, lastUploadDate, ownerUid }
  vlogs: [],
  blogs: [],
  activeTheme: 'theme-lavender',
  reminderEnabled: true,
  reminderTime: '09:00',
  currentPlayingVlog: null,
  currentReadingBlog: null,
  playbackInterval: null,
  playbackProgress: 0,
  playbackDuration: 30, // seconds
  isPlaying: false,
  followedChannels: [], // list of creator names the user follows
  channelLikes: {}, // vlogId: likedByUser (true/false)
  channelNotify: [], // list of creator names for notify bell
  chats: {} // conversation history: { channelName: [messages] }
};

// --- Avatar Map for fast rendering SVG backgrounds ---
const avatarClassMap = {
  avatar1: 'option-1',
  avatar2: 'option-2',
  avatar3: 'option-3',
  avatar4: 'option-4'
};

function renderAvatar(element, avatar) {
  if (!element) return;
  element.className = element.className.replace(/\boption-\d\b/g, ''); // clear preset classes
  if (avatar && (avatar.startsWith('data:image') || avatar.startsWith('http'))) {
    element.style.backgroundImage = `url(${avatar})`;
    element.classList.remove('option-1', 'option-2', 'option-3', 'option-4');
  } else {
    const avatarClass = avatarClassMap[avatar] || 'option-1';
    element.classList.add(avatarClass);
    element.style.backgroundImage = ''; // clear custom
  }
}

// --- Mock Data Templates ---
const DEFAULT_VLOGS = [
  {
    id: 'mock-vlog-1',
    title: '24 Hours in Tokyo: Clay Cafe Tour 🍵',
    creator: 'NomadLife',
    creatorAvatar: 'avatar3',
    views: 14205,
    likes: 4120,
    likedByUser: false,
    duration: '0:30',
    template: 'sunset',
    description: 'Exploring the hidden alleyways of Tokyo and stumbled upon this amazing claymorphism-themed cafe! Watch as we try pottery and sip on delicious matchas. #TokyoVlogs #ClayCafe #TravelGuide',
    comments: [
      { author: 'Sora_K', avatar: 'avatar1', content: 'That clay cafe looks so cozy! Added to my travel list.', time: '2h ago' },
      { author: 'Vlogfan99', avatar: 'avatar2', content: 'Great camera work! What lens did you use?', time: '5h ago' }
    ]
  },
  {
    id: 'mock-vlog-2',
    title: 'Setting up my Claymorphism Workspace 💻',
    creator: 'DesignByte',
    creatorAvatar: 'avatar2',
    views: 8934,
    likes: 2890,
    likedByUser: false,
    duration: '1:00',
    template: 'neon',
    description: 'Transforming my desk with cozy pastel textures, soft lighting, and rounded gadgets. Designing a neomorphic clay-themed dashboard live. Let me know what you think of this setup!',
    comments: [
      { author: 'CodeNewb', avatar: 'avatar4', content: 'Wow, the shadows look so soft. Beautiful setup!', time: '1h ago' }
    ]
  },
  {
    id: 'mock-vlog-3',
    title: 'A peaceful morning listening to ocean waves 🌊',
    creator: 'MindfulVlogs',
    creatorAvatar: 'avatar1',
    views: 23091,
    likes: 12050,
    likedByUser: false,
    duration: '2:30',
    template: 'ocean',
    description: 'Woke up at 5:00 AM to capture the high tide in Malibu. Take a breath, listen to the tide, and relax. #Relaxation #BeachWalks #MalibuSunrise',
    comments: [
      { author: 'ChillVibes', avatar: 'avatar3', content: 'Literally fell asleep watching this, so relaxing.', time: '30m ago' }
    ]
  }
];

const DEFAULT_BLOGS = [
  {
    id: 'mock-blog-1',
    title: 'How to Master Claymorphic Design in CSS',
    category: 'Design',
    cover: 'clay-pink-gradient',
    creator: 'DesignByte',
    creatorAvatar: 'avatar2',
    date: 'June 5, 2026',
    content: `<p>Claymorphism is the latest trend taking over modern UI/UX design. Characterized by soft inner and outer shadows, pastel backgrounds, and rounded corners, it creates a tactile, 3D look resembling clay modeling. Unlike flat design, it invites users to interact and "touch" components.</p>
    <p>In this guide, we'll build a claymorphic card step-by-step using pure CSS variables.</p>
    <h3>Step 1: Background & Color Palette</h3>
    <p>Claymorphism relies heavily on backdrop blending. Always choose light pastel gradients for the background to make components float. Avoid pitch-black backgrounds, as they mute the soft shadows.</p>
    <h3>Step 2: Dual Inner Shadows</h3>
    <p>The secret recipe of claymorphism is combining two <code>box-shadow</code> styles: an outer drop-shadow for elevation, and double inset shadows (a white highlight on the top-left, and a dark shading on the bottom-right). Here is a snippet:</p>
    <pre style="background: rgba(0,0,0,0.05); padding: 12px; border-radius: 12px; font-family: monospace; font-size: 0.9rem; overflow-x: auto; margin: 12px 0;">
box-shadow: 
  10px 10px 20px rgba(0, 0, 0, 0.1),
  inset -8px -8px 16px rgba(0, 0, 0, 0.08),
  inset 8px 8px 16px rgba(255, 255, 255, 0.85);
    </pre>
    <p>Implement this on your buttons and input fields to give them an instantly squishy, clay-like appearance!</p>`,
    comments: [
      { author: 'WebDevSteve', avatar: 'avatar1', content: 'This is brilliant! Changing my personal portfolio to clay theme now.', time: '3d ago' }
    ]
  },
  {
    id: 'mock-blog-2',
    title: 'Top 5 Vlogging Gadgets for Beginners in 2026',
    category: 'Gear',
    cover: 'clay-blue-gradient',
    creator: 'NomadLife',
    creatorAvatar: 'avatar3',
    date: 'June 3, 2026',
    content: `<p>Starting your vlogging journey can be overwhelming with the sheer number of cameras, microphones, and lighting options available on the market today.</p>
    <p>Here is our list of the top 5 essential gear items to start creating high-quality content without breaking the bank:</p>
    <ol style="margin-left: 20px; margin-bottom: 15px;">
      <li><strong>Compact Mirrorless Camera (with flip-out screen):</strong> Crucial for framing yourself easily.</li>
      <li><strong>Directional Shotgun Mic:</strong> High quality directional audio cuts out room reverb and wind noise.</li>
      <li><strong>GorillaPod / Flexible Tripod:</strong> Helps you shoot steady footage on the move.</li>
      <li><strong>Portable LED Light Panel:</strong> Keeps your face bright and clear during indoor or evening shoots.</li>
      <li><strong>Extra Battery Packs:</strong> Because 4K recording drains juice faster than you think!</li>
    </ol>
    <p>Remember, the best camera is the one you have with you. Even a modern flagship smartphone with a good microphone can produce stunning vlogs!</p>`,
    comments: [
      { author: 'VlogStar', avatar: 'avatar4', content: 'Completely agree on the shotgun mic. Audio quality is 70% of a video.', time: '4d ago' }
    ]
  }
];

const MOCK_CHANNELS = [
  {
    channelName: 'NomadLife',
    username: 'Nomad Life',
    avatar: 'avatar3',
    banner: 'banner-sky',
    subscribers: 12500,
    bio: 'Wandering the world one coffee at a time. Vlog posts every week! 🗺️✈️'
  },
  {
    channelName: 'DesignByte',
    username: 'Design Byte',
    avatar: 'avatar2',
    banner: 'banner-peach',
    subscribers: 8400,
    bio: 'UI/UX, code setups, and creative styling guides. Join the neomorphic movement! 💻🎨'
  },
  {
    channelName: 'MindfulVlogs',
    username: 'Mindful Vlogs',
    avatar: 'avatar1',
    banner: 'banner-lavender',
    subscribers: 24000,
    bio: 'Slow living, meditation, ocean sounds, and calm mornings. Breathe in, breathe out. 🧘‍♂️🌊'
  }
];

// --- Database Seeding ---
async function seedDatabaseIfEmpty() {
  try {
    const vlogsRef = collection(db, 'vlogs');
    const querySnapshot = await getDocs(query(vlogsRef, limit(1)));
    if (querySnapshot.empty) {
      console.log("Firestore is empty. Seeding default channels, vlogs, and blogs...");
      
      // 1. Seed Channels
      for (const ch of MOCK_CHANNELS) {
        await setDoc(doc(db, 'channels', ch.channelName), {
          ...ch,
          ownerUid: 'system_mock',
          createdAt: new Date().toISOString()
        });
      }

      // 2. Seed Vlogs
      for (const vlog of DEFAULT_VLOGS) {
        await setDoc(doc(db, 'vlogs', vlog.id), {
          ...vlog,
          ownerUid: 'system_mock',
          createdAt: new Date().toISOString()
        });
      }

      // 3. Seed Blogs
      for (const blog of DEFAULT_BLOGS) {
        await setDoc(doc(db, 'blogs', blog.id), {
          ...blog,
          ownerUid: 'system_mock',
          createdAt: new Date().toISOString()
        });
      }
      console.log("Firestore seeding complete!");
    }
  } catch (err) {
    console.warn("Could not seed database (check your Firestore security rules):", err);
  }
}

// --- Initializer & LocalStorage Helpers ---
function loadLocalSettings() {
  try {
    const storedFollowed = localStorage.getItem('vlogydays_followed');
    if (storedFollowed) state.followedChannels = JSON.parse(storedFollowed);

    const storedLikes = localStorage.getItem('vlogydays_channelLikes');
    if (storedLikes) state.channelLikes = JSON.parse(storedLikes);

    const storedNotify = localStorage.getItem('vlogydays_channelNotify');
    if (storedNotify) state.channelNotify = JSON.parse(storedNotify);

    const storedTheme = localStorage.getItem('vlogydays_theme');
    if (storedTheme) {
      state.activeTheme = storedTheme;
      document.body.className = storedTheme;
    }
    
    const storedReminder = localStorage.getItem('vlogydays_reminder');
    if (storedReminder !== null) {
      state.reminderEnabled = storedReminder === 'true';
      const toggle = document.getElementById('reminderToggle');
      if (toggle) toggle.checked = state.reminderEnabled;
    }

    const storedReminderTime = localStorage.getItem('vlogydays_reminderTime');
    if (storedReminderTime) {
      state.reminderTime = storedReminderTime;
      const timeInput = document.getElementById('reminderTime');
      if (timeInput) timeInput.value = state.reminderTime;
    }
  } catch (e) {
    console.warn("Failed to load local settings: ", e);
  }
}

let vlogsUnsubscribe = null;
let blogsUnsubscribe = null;

function listenToVlogs() {
  try {
    if (vlogsUnsubscribe) vlogsUnsubscribe();
    const q = collection(db, 'vlogs');
    vlogsUnsubscribe = onSnapshot(q, (snapshot) => {
      const updatedVlogs = [];
      snapshot.forEach((d) => {
        updatedVlogs.push({ id: d.id, ...d.data() });
      });
      updatedVlogs.sort((a, b) => {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return bTime - aTime;
      });
      state.vlogs = updatedVlogs;
      renderVlogsFeed();
      updateProfileDisplays();

      // Sync active player modal
      if (state.currentPlayingVlog) {
        const updatedVlog = state.vlogs.find(v => v.id === state.currentPlayingVlog.id);
        if (updatedVlog) {
          state.currentPlayingVlog = updatedVlog;
          const vlogLikeCountEl = document.getElementById('vlogLikeCount');
          if (vlogLikeCountEl) vlogLikeCountEl.innerText = updatedVlog.likes;
          const modalVlogViewsEl = document.getElementById('modalVlogViews');
          if (modalVlogViewsEl) modalVlogViewsEl.innerText = formatSubscribers(updatedVlog.views) + ' views';
          renderVlogComments();
        }
      }
    }, (err) => {
      console.warn("Vlogs stream error: ", err);
    });
  } catch (e) {
    console.warn("Error in listenToVlogs: ", e);
  }
}

function listenToBlogs() {
  try {
    if (blogsUnsubscribe) blogsUnsubscribe();
    const q = collection(db, 'blogs');
    blogsUnsubscribe = onSnapshot(q, (snapshot) => {
      const updatedBlogs = [];
      snapshot.forEach((d) => {
        updatedBlogs.push({ id: d.id, ...d.data() });
      });
      updatedBlogs.sort((a, b) => {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return bTime - aTime;
      });
      state.blogs = updatedBlogs;
      renderBlogsFeed();
      updateProfileDisplays();

      // Sync active blog reader modal
      if (state.currentReadingBlog) {
        const updatedBlog = state.blogs.find(b => b.id === state.currentReadingBlog.id);
        if (updatedBlog) {
          state.currentReadingBlog = updatedBlog;
          renderBlogComments();
        }
      }
    }, (err) => {
      console.warn("Blogs stream error: ", err);
    });
  } catch (e) {
    console.warn("Error in listenToBlogs: ", e);
  }
}

async function initApp() {
  // 1. Setup Event listeners immediately so page won't reload on errors
  try {
    loadLocalSettings();
    setupEventListeners();
  } catch (e) {
    console.error("Error during initial event listener setup: ", e);
  }

  // 2. Load Auth and Firestore safely
  try {
    auth.onAuthStateChanged(async (user) => {
      try {
        if (user) {
          console.log("Firebase Auth: Logged in (UID:", user.uid + ")");
          
          // Query channels collection where ownerUid == user.uid
          const q = query(collection(db, 'channels'), where('ownerUid', '==', user.uid));
          const querySnapshot = await getDocs(q);
          
          if (!querySnapshot.empty) {
            state.userChannel = querySnapshot.docs[0].data();
            localStorage.setItem('vlogydays_userChannel', JSON.stringify(state.userChannel));
          } else {
            console.log("No channel found for this UID.");
            state.userChannel = null;
            localStorage.removeItem('vlogydays_userChannel');
          }
        } else {
          console.log("No user active.");
          state.userChannel = null;
          localStorage.removeItem('vlogydays_userChannel');
        }
      } catch (err) {
        console.error("Error verifying channel profile: ", err);
      }

      // Display toggle based on Google login state
      if (auth.currentUser) {
        showMainApp();
      } else {
        showSignupScreen();
      }
    });
  } catch (e) {
    console.error("Auth initialization failed: ", e);
  }

  try {
    await seedDatabaseIfEmpty();
  } catch (e) {
    console.warn("Seeding failed: ", e);
  }

  listenToVlogs();
  listenToBlogs();

  try {
    startNotificationInterval();
  } catch (e) {
    console.warn("Notification timer startup failed: ", e);
  }
}

function showSignupScreen() {
  const signupScreen = document.getElementById('signupScreen');
  if (signupScreen) signupScreen.classList.remove('hidden');
  const mainApp = document.getElementById('mainApp');
  if (mainApp) mainApp.classList.add('hidden');
}

function showMainApp() {
  const signupScreen = document.getElementById('signupScreen');
  if (signupScreen) signupScreen.classList.add('hidden');
  const mainApp = document.getElementById('mainApp');
  if (mainApp) mainApp.classList.remove('hidden');

  // Display profile tab conditional layout
  const activeView = document.getElementById('activeChannelProfileView');
  const noActiveView = document.getElementById('noChannelProfileView');

  if (state.userChannel) {
    if (activeView) activeView.classList.remove('hidden');
    if (noActiveView) noActiveView.classList.add('hidden');
    updateProfileDisplays();
  } else {
    if (activeView) activeView.classList.add('hidden');
    if (noActiveView) noActiveView.classList.remove('hidden');
  }
}

function updateProfileDisplays() {
  if (!state.userChannel) return;

  // Render text data
  const title = document.getElementById('channelDisplayTitle');
  if (title) title.innerText = state.userChannel.username;
  const name = document.getElementById('channelDisplayName');
  if (name) name.innerText = '@' + state.userChannel.channelName;
  const bio = document.getElementById('channelDisplayBio');
  if (bio) bio.innerText = state.userChannel.bio || 'Welcome to my claymorphic creation space!';
  const subs = document.getElementById('subscriberCount');
  if (subs) subs.innerText = formatSubscribers(state.userChannel.subscribers);

  // Set avatar background
  const profileAvatar = document.getElementById('profileAvatar');
  if (profileAvatar) renderAvatar(profileAvatar, state.userChannel.avatar);
  
  // Set banner color
  const bannerTheme = state.userChannel.banner || 'banner-lavender';
  const profileBanner = document.getElementById('profileBanner');
  if (profileBanner) profileBanner.className = `profile-banner-clay ${bannerTheme}`;

  // Update counters
  const myVlogs = state.vlogs.filter(v => v.creator === state.userChannel.channelName);
  const myBlogs = state.blogs.filter(b => b.creator === state.userChannel.channelName);
  
  const vlogCount = document.getElementById('vlogCount');
  if (vlogCount) vlogCount.innerText = myVlogs.length;
  const blogCount = document.getElementById('blogCount');
  if (blogCount) blogCount.innerText = myBlogs.length;

  // Update visibility badge
  const visibilityText = document.getElementById('visibilityStatusText');
  const visibilityBadge = document.getElementById('channelVisibilityBadge');
  if (visibilityText && visibilityBadge) {
    if (state.userChannel.isPublic !== false) {
      visibilityText.innerText = 'Public';
      const badgeIcon = visibilityBadge.querySelector('i');
      if (badgeIcon) badgeIcon.className = 'fa-solid fa-globe';
      visibilityBadge.style.color = '';
    } else {
      visibilityText.innerText = 'Private';
      const badgeIcon = visibilityBadge.querySelector('i');
      if (badgeIcon) badgeIcon.className = 'fa-solid fa-lock';
      visibilityBadge.style.color = '#ff5c5c';
    }
  }

  renderUserContentGrid(myVlogs, myBlogs);
}

function formatSubscribers(count) {
  if (count >= 1000) {
    return (count / 1000).toFixed(1) + 'K';
  }
  return count;
}

// --- Render Methods ---
function renderVlogsFeed() {
  const container = document.querySelector('.vlogs-vertical-scroll');
  if (!container) return;
  container.innerHTML = '';

  const visibleVlogs = state.vlogs.filter(v => {
    if (state.userChannel && v.creator === state.userChannel.channelName) {
      return state.userChannel.isPublic !== false;
    }
    return true;
  });

  visibleVlogs.forEach(v => {
    const isLiked = state.channelLikes[v.id] === true;
    const activeLikeClass = isLiked ? 'liked' : '';
    const activeLikeHeart = isLiked ? 'fa-solid' : 'fa-regular';

    const card = document.createElement('div');
    card.className = 'vlog-reel-card';
    card.innerHTML = `
      <div class="vlog-visualizer-bg color-${v.template}">
        <div class="visualizer-overlay">
          <div class="vlog-sphere"></div>
          <div class="vlog-sphere"></div>
          <div class="vlog-sphere"></div>
          <button class="play-mock-btn" data-id="${v.id}"><i class="fa-solid fa-play"></i></button>
        </div>
      </div>
      <div class="vlog-overlay-content">
        <div class="vlog-info-left">
          <div class="vlog-creator-row">
            <div class="avatar-mini"></div>
            <span>${v.creator}</span>
          </div>
          <h3>${v.title}</h3>
          <p>${v.description}</p>
        </div>
        <div class="vlog-side-actions">
          <button class="action-btn-bubble like-vlog-btn ${activeLikeClass}" data-id="${v.id}">
            <i class="${activeLikeHeart} fa-heart"></i>
            <span>${v.likes}</span>
          </button>
          <button class="action-btn-bubble comment-vlog-btn" data-id="${v.id}">
            <i class="fa-regular fa-comment-dots"></i>
            <span>${v.comments ? v.comments.length : 0}</span>
          </button>
        </div>
      </div>
    `;
    renderAvatar(card.querySelector('.avatar-mini'), v.creatorAvatar);
    container.appendChild(card);
  });
}

function renderBlogsFeed() {
  const container = document.querySelector('.blogs-grid');
  if (!container) return;
  container.innerHTML = '';

  const visibleBlogs = state.blogs.filter(b => {
    if (state.userChannel && b.creator === state.userChannel.channelName) {
      return state.userChannel.isPublic !== false;
    }
    return true;
  });

  visibleBlogs.forEach(b => {
    const card = document.createElement('div');
    card.className = 'clay-card blog-card';
    card.innerHTML = `
      <div>
        <div class="blog-card-header">
          <span class="blog-badge">${b.category}</span>
          <span class="blog-date" style="margin:0">${b.date}</span>
        </div>
        <div class="blog-card-cover ${b.cover}">
          <i class="fa-solid fa-file-pen" style="font-size: 2.5rem; opacity: 0.45; color: var(--text-main);"></i>
        </div>
        <h3>${b.title}</h3>
        <p class="blog-desc-preview">${stripHTML(b.content)}</p>
      </div>
      <div class="blog-card-footer">
        <div class="author-info-mini">
          <div class="avatar-mini"></div>
          <span>${b.creator}</span>
        </div>
        <button class="clay-btn clay-btn-secondary read-blog-btn" data-id="${b.id}" style="padding: 8px 16px; font-size: 0.85rem;">
          Read <i class="fa-solid fa-book-open"></i>
        </button>
      </div>
    `;
    renderAvatar(card.querySelector('.avatar-mini'), b.creatorAvatar);
    container.appendChild(card);
  });
}

function renderUserContentGrid(vlogs, blogs) {
  const vlogsList = document.getElementById('myVlogsList');
  const blogsList = document.getElementById('myBlogsList');

  if (vlogsList) {
    vlogsList.innerHTML = '';
    if (vlogs.length === 0) {
      vlogsList.innerHTML = `<p class="no-content" style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 40px 0;">No vlogs uploaded yet. Start sharing today!</p>`;
    } else {
      vlogs.forEach(v => {
        const card = document.createElement('div');
        card.className = `my-vlog-thumb color-${v.template}`;
        card.innerHTML = `
          <div class="thumb-overlay"></div>
          <span class="play-badge-thumb"><i class="fa-solid fa-play"></i></span>
          <h4>${v.title}</h4>
          <span>${v.views} views • ${v.duration}</span>
        `;
        card.addEventListener('click', () => openVlogPlayer(v));
        vlogsList.appendChild(card);
      });
    }
  }

  if (blogsList) {
    blogsList.innerHTML = '';
    if (blogs.length === 0) {
      blogsList.innerHTML = `<p class="no-content" style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 40px 0;">No blogs published yet. Write something beautiful!</p>`;
    } else {
      blogs.forEach(b => {
        const card = document.createElement('div');
        card.className = `my-blog-thumb ${b.cover}`;
        card.innerHTML = `
          <div class="thumb-overlay" style="background: linear-gradient(0deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0) 80%);"></div>
          <span class="play-badge-thumb" style="background: rgba(255,255,255,0.3);"><i class="fa-solid fa-book"></i></span>
          <h4>${b.title}</h4>
          <span>Category: ${b.category} • ${b.date}</span>
        `;
        card.addEventListener('click', () => openBlogReader(b));
        blogsList.appendChild(card);
      });
    }
  }
}

// --- Navigation View Toggles ---
function switchView(screenId) {
  document.querySelectorAll('.app-screen').forEach(screen => {
    screen.classList.add('hidden');
  });

  const targetScreen = document.getElementById(screenId);
  if (targetScreen) targetScreen.classList.remove('hidden');

  document.querySelectorAll('.sidebar-nav .nav-item').forEach(btn => {
    btn.classList.remove('active');
  });
  
  const homeBtn = document.getElementById('sidebarHomeBtn');
  if (homeBtn) homeBtn.classList.remove('active');
  const settingsBtn = document.getElementById('sidebarSettingsBtn');
  if (settingsBtn) settingsBtn.classList.remove('active');

  if (screenId === 'feedScreen') {
    const feedScreenBtn = document.querySelector('[data-target="feedScreenBtn"]');
    if (feedScreenBtn) feedScreenBtn.classList.add('active');
    if (homeBtn) homeBtn.classList.add('active');
    
    const mobHome = document.getElementById('mobHomeBtn');
    if (mobHome) mobHome.classList.add('active');
    const mobExplore = document.getElementById('mobExploreBtn');
    if (mobExplore) mobExplore.classList.remove('active');
    const mobProfile = document.getElementById('mobProfileBtn');
    if (mobProfile) mobProfile.classList.remove('active');
    const mobSettings = document.getElementById('mobSettingsBtn');
    if (mobSettings) mobSettings.classList.remove('active');
  } else if (screenId === 'profileScreen') {
    const profileScreenBtn = document.querySelector('[data-target="profileScreenBtn"]');
    if (profileScreenBtn) profileScreenBtn.classList.add('active');
    
    const mobProfile = document.getElementById('mobProfileBtn');
    if (mobProfile) mobProfile.classList.add('active');
    const mobHome = document.getElementById('mobHomeBtn');
    if (mobHome) mobHome.classList.remove('active');
    const mobExplore = document.getElementById('mobExploreBtn');
    if (mobExplore) mobExplore.classList.remove('active');
    const mobSettings = document.getElementById('mobSettingsBtn');
    if (mobSettings) mobSettings.classList.remove('active');
  } else if (screenId === 'settingsScreen') {
    if (settingsBtn) settingsBtn.classList.add('active');
    const mobSettings = document.getElementById('mobSettingsBtn');
    if (mobSettings) mobSettings.classList.add('active');
    
    const mobHome = document.getElementById('mobHomeBtn');
    if (mobHome) mobHome.classList.remove('active');
    const mobExplore = document.getElementById('mobExploreBtn');
    if (mobExplore) mobExplore.classList.remove('active');
    const mobProfile = document.getElementById('mobProfileBtn');
    if (mobProfile) mobProfile.classList.remove('active');
  }
}

// --- Event Listeners Setup ---
function setupEventListeners() {
  // 1. Google Sign-In Submit
  const googleSignInBtn = document.getElementById('googleSignInBtn');
  if (googleSignInBtn) {
    googleSignInBtn.addEventListener('click', async () => {
      try {
        const provider = new GoogleAuthProvider();
        await signInWithPopup(auth, provider);
      } catch (err) {
        console.error("Google sign in error: ", err);
        if (err.code === 'auth/cancelled-popup-request' || err.code === 'auth/popup-closed-by-user') {
          console.warn("Google Sign-in popup was closed or cancelled by the user or browser.");
          return;
        }
        alert("Failed to sign in with Google: " + err.message + "\n\n(Tip: Make sure Google Sign-in is enabled in your Firebase console under Authentication -> Sign-in method!)");
      }
    });
  }

  // 1b. Profile Create Channel Submit
  const profileCreateForm = document.getElementById('profileCreateChannelForm');
  if (profileCreateForm) {
    profileCreateForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!auth.currentUser) {
        alert("You must be logged in to create a channel.");
        return;
      }

      const usernameInput = document.getElementById('createUsername');
      const channelNameInput = document.getElementById('createChannelName');
      const bioInput = document.getElementById('createBio');
      
      const username = usernameInput ? usernameInput.value.trim() : "";
      const channelName = channelNameInput ? channelNameInput.value.trim().replace(/\s+/g, '') : "";
      const bio = bioInput ? bioInput.value.trim() : "";
      
      const checkedAvatar = document.querySelector('input[name="createAvatarSelect"]:checked');
      const avatar = checkedAvatar ? checkedAvatar.value : 'avatar1';
      const fileInput = document.getElementById('createAvatarFile');

      if (!username || !channelName) {
        alert("Please enter both a name and a channel name.");
        return;
      }

      const saveChannel = async (avatarValue) => {
        try {
          const channelRef = doc(db, 'channels', channelName);
          const channelDoc = await getDoc(channelRef);
          if (channelDoc.exists()) {
            alert("Channel name is already taken! Please choose another handle.");
            return;
          }

          // Save channel profile in Firestore
          state.userChannel = {
            username,
            channelName,
            bio,
            avatar: avatarValue,
            banner: 'banner-lavender',
            subscribers: 2430, // Mock initial subscriber base
            lastUploadDate: '',
            isPublic: true,
            ownerUid: auth.currentUser.uid,
            createdAt: new Date().toISOString()
          };

          await setDoc(channelRef, state.userChannel);
          localStorage.setItem('vlogydays_userChannel', JSON.stringify(state.userChannel));
          showMainApp();
        } catch (err) {
          console.error("Detailed Error creating channel:", err);
          console.error("Current Firebase Configuration used by the app:", firebaseConfig);
          let userMessage = `Failed to create channel: ${err.message}\n\n`;
          userMessage += `🔍 Active Project ID: "${firebaseConfig.projectId}"\n\n`;
          
          if (err.code === 'permission-denied') {
            userMessage += "👉 Error Code: permission-denied\nThis means your Firestore Security Rules are blocking the write. Make sure you went to the 'Rules' tab in Firestore Console and published the rules from firestore.rules!";
          } else if (err.message && (err.message.includes('offline') || err.message.includes('client is offline'))) {
            userMessage += "👉 Error Code: offline / network-error\nThe Firestore client cannot reach the server. This usually happens if:\n1. The Project ID listed above does not match your Firebase Console project settings.\n2. You just created the database and need to refresh this page (Ctrl + F5).\n3. Your browser Shields or Ad-blocker is blocking connection to firestore.googleapis.com.";
          } else {
            userMessage += `👉 Error Code: ${err.code || 'unknown'}\nTip: Open your browser's Developer Tools (press F12, go to Console) to inspect the full error details. Make sure your Firestore Database is created as (default) in the Firebase Console!`;
          }
          
          alert(userMessage);
        }
      };

      if (fileInput && fileInput.files && fileInput.files[0]) {
        const reader = new FileReader();
        reader.onload = function(evt) {
          saveChannel(evt.target.result);
        };
        reader.readAsDataURL(fileInput.files[0]);
      } else {
        saveChannel(avatar);
      }
    });
  }

  // 2. Sidebar Toggles (PC)
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-target') === 'feedScreenBtn' ? 'feedScreen' : 'profileScreen';
      switchView(target);
    });
  });

  const sidebarHomeBtn = document.getElementById('sidebarHomeBtn');
  if (sidebarHomeBtn) sidebarHomeBtn.addEventListener('click', () => switchView('feedScreen'));
  
  const sidebarSettingsBtn = document.getElementById('sidebarSettingsBtn');
  if (sidebarSettingsBtn) sidebarSettingsBtn.addEventListener('click', () => switchView('settingsScreen'));

  // 3. Mobile Toggles
  const mobHomeBtn = document.getElementById('mobHomeBtn');
  if (mobHomeBtn) mobHomeBtn.addEventListener('click', () => switchView('feedScreen'));
  
  const mobExploreBtn = document.getElementById('mobExploreBtn');
  if (mobExploreBtn) {
    mobExploreBtn.addEventListener('click', () => {
      switchView('feedScreen');
      const mobHome = document.getElementById('mobHomeBtn');
      if (mobHome) mobHome.classList.remove('active');
      mobExploreBtn.classList.add('active');
    });
  }
  
  const mobProfileBtn = document.getElementById('mobProfileBtn');
  if (mobProfileBtn) mobProfileBtn.addEventListener('click', () => switchView('profileScreen'));
  
  const mobSettingsBtn = document.getElementById('mobSettingsBtn');
  if (mobSettingsBtn) mobSettingsBtn.addEventListener('click', () => switchView('settingsScreen'));

  // 4. Feed view toggle (Vlogs vs Blogs)
  const toggleVlogs = document.getElementById('toggleVlogs');
  if (toggleVlogs) {
    toggleVlogs.addEventListener('click', () => {
      toggleVlogs.classList.add('active');
      const toggleBlogs = document.getElementById('toggleBlogs');
      if (toggleBlogs) toggleBlogs.classList.remove('active');
      const vlogsView = document.getElementById('vlogsView');
      if (vlogsView) vlogsView.classList.add('active-view');
      const blogsView = document.getElementById('blogsView');
      if (blogsView) blogsView.classList.remove('active-view');
    });
  }

  const toggleBlogs = document.getElementById('toggleBlogs');
  if (toggleBlogs) {
    toggleBlogs.addEventListener('click', () => {
      toggleBlogs.classList.add('active');
      const toggleVlogs = document.getElementById('toggleVlogs');
      if (toggleVlogs) toggleVlogs.classList.remove('active');
      const blogsView = document.getElementById('blogsView');
      if (blogsView) blogsView.classList.add('active-view');
      const vlogsView = document.getElementById('vlogsView');
      if (vlogsView) vlogsView.classList.remove('active-view');
    });
  }

  // 5. Interactive Reels/Vlog Event delegation (Feed view)
  const vlogsScroll = document.querySelector('.vlogs-vertical-scroll');
  if (vlogsScroll) {
    vlogsScroll.addEventListener('click', (e) => {
      const playBtn = e.target.closest('.play-mock-btn');
      const likeBtn = e.target.closest('.like-vlog-btn');
      const commentBtn = e.target.closest('.comment-vlog-btn');

      if (playBtn) {
        const id = playBtn.getAttribute('data-id');
        const vlog = state.vlogs.find(v => v.id === id);
        if (vlog) openVlogPlayer(vlog);
      }

      if (likeBtn) {
        const id = likeBtn.getAttribute('data-id');
        toggleLikeVlog(id);
      }

      if (commentBtn) {
        const id = commentBtn.getAttribute('data-id');
        const vlog = state.vlogs.find(v => v.id === id);
        if (vlog) openVlogPlayer(vlog);
      }
    });
  }

  // 6. Blogs Event Delegation (Feed view)
  const blogsGrid = document.querySelector('.blogs-grid');
  if (blogsGrid) {
    blogsGrid.addEventListener('click', (e) => {
      const readBtn = e.target.closest('.read-blog-btn');
      if (readBtn) {
        const id = readBtn.getAttribute('data-id');
        const blog = state.blogs.find(b => b.id === id);
        if (blog) openBlogReader(blog);
      }
    });
  }

  // 7. Profile Tabs navigation
  document.querySelectorAll('.profile-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.profile-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const targetTab = btn.getAttribute('data-tab');
      document.querySelectorAll('.profile-tab-content').forEach(tab => {
        tab.classList.remove('active-tab');
      });
      const tabEl = document.getElementById(targetTab);
      if (tabEl) tabEl.classList.add('active-tab');
    });
  });

  // 8. Profile Content Inner Tab toggles
  const subContentVlogs = document.getElementById('subContentVlogs');
  if (subContentVlogs) {
    subContentVlogs.addEventListener('click', () => {
      subContentVlogs.classList.add('active');
      const subContentBlogs = document.getElementById('subContentBlogs');
      if (subContentBlogs) subContentBlogs.classList.remove('active');
      const myVlogsList = document.getElementById('myVlogsList');
      if (myVlogsList) myVlogsList.classList.add('active-sub-view');
      const myBlogsList = document.getElementById('myBlogsList');
      if (myBlogsList) myBlogsList.classList.remove('active-sub-view');
    });
  }

  const subContentBlogs = document.getElementById('subContentBlogs');
  if (subContentBlogs) {
    subContentBlogs.addEventListener('click', () => {
      subContentBlogs.classList.add('active');
      const subVlogs = document.getElementById('subContentVlogs');
      if (subVlogs) subVlogs.classList.remove('active');
      const myBlogsList = document.getElementById('myBlogsList');
      if (myBlogsList) myBlogsList.classList.add('active-sub-view');
      const myVlogsList = document.getElementById('myVlogsList');
      if (myVlogsList) myVlogsList.classList.remove('active-sub-view');
    });
  }

  // 9. Modal Open/Close Controls
  const customizeBtn = document.getElementById('customizeProfileBtn');
  if (customizeBtn) customizeBtn.addEventListener('click', openCustomizeModal);
  
  const closeCustomizeBtn = document.getElementById('closeCustomizeModal');
  if (closeCustomizeBtn) closeCustomizeBtn.addEventListener('click', closeCustomizeModal);
  
  const closeBlogBtn = document.getElementById('closeBlogModal');
  if (closeBlogBtn) closeBlogBtn.addEventListener('click', closeBlogModal);
  
  const closeVlogBtn = document.getElementById('closeVlogModal');
  if (closeVlogBtn) closeVlogBtn.addEventListener('click', closeVlogModal);
  
  const closeContactBtn = document.getElementById('closeContactModal');
  if (closeContactBtn) {
    closeContactBtn.addEventListener('click', () => {
      const contactModal = document.getElementById('contactModal');
      if (contactModal) contactModal.classList.add('hidden');
    });
  }
  
  const closeChatBtn = document.getElementById('closeChatModal');
  if (closeChatBtn) {
    closeChatBtn.addEventListener('click', () => {
      const chatModal = document.getElementById('chatModal');
      if (chatModal) chatModal.classList.add('hidden');
      if (chatUnsubscribe) {
        chatUnsubscribe();
        chatUnsubscribe = null;
      }
    });
  }

  // 10. Forms Submissions
  const customizeForm = document.getElementById('customizeForm');
  if (customizeForm) customizeForm.addEventListener('submit', handleProfileUpdate);
  
  const uploadVlogForm = document.getElementById('uploadVlogForm');
  if (uploadVlogForm) uploadVlogForm.addEventListener('submit', handleVlogUpload);
  
  const uploadBlogForm = document.getElementById('uploadBlogForm');
  if (uploadBlogForm) uploadBlogForm.addEventListener('submit', handleBlogUpload);
  
  const blogCommentForm = document.getElementById('blogCommentForm');
  if (blogCommentForm) blogCommentForm.addEventListener('submit', handleBlogCommentSubmit);
  
  const vlogCommentForm = document.getElementById('vlogCommentForm');
  if (vlogCommentForm) vlogCommentForm.addEventListener('submit', handleVlogCommentSubmit);

  // 11. Theme Selection
  document.querySelectorAll('.theme-picker-group .theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.theme-picker-group .theme-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const targetTheme = btn.getAttribute('data-theme');
      state.activeTheme = targetTheme;
      document.body.className = targetTheme;
      localStorage.setItem('vlogydays_theme', targetTheme);
    });
  });

  // 12. Settings Reminder Toggles & test alerts
  const reminderToggle = document.getElementById('reminderToggle');
  if (reminderToggle) {
    reminderToggle.addEventListener('change', (e) => {
      state.reminderEnabled = e.target.checked;
      localStorage.setItem('vlogydays_reminder', state.reminderEnabled);
    });
  }

  const reminderTimeInput = document.getElementById('reminderTime');
  if (reminderTimeInput) {
    reminderTimeInput.addEventListener('change', (e) => {
      state.reminderTime = e.target.value;
      localStorage.setItem('vlogydays_reminderTime', state.reminderTime);
    });
  }

  const testReminderBtn = document.getElementById('testReminderBtn');
  if (testReminderBtn) {
    testReminderBtn.addEventListener('click', () => {
      triggerUploadReminder(true);
    });
  }

  const closeToastBtn = document.getElementById('closeToastBtn');
  if (closeToastBtn) closeToastBtn.addEventListener('click', hideReminderToast);

  const resetAppBtn = document.getElementById('resetAppBtn');
  if (resetAppBtn) {
    resetAppBtn.addEventListener('click', () => {
      if (confirm('Are you sure you want to log out and reset local storage settings?')) {
        localStorage.clear();
        signOut(auth).then(() => {
          location.reload();
        }).catch(err => {
          location.reload();
        });
      }
    });
  }

  // 13. Video Player Controls
  const videoPlayPauseBtn = document.getElementById('videoPlayPauseBtn');
  if (videoPlayPauseBtn) videoPlayPauseBtn.addEventListener('click', toggleVideoPlay);

  // 14. Channel Search Event Listeners
  const searchInput = document.getElementById('channelSearchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  const searchResultsBox = document.getElementById('channelSearchResults');

  if (searchInput && clearSearchBtn && searchResultsBox) {
    searchInput.addEventListener('input', async (e) => {
      const queryStr = e.target.value.trim().toLowerCase();
      if (queryStr.length > 0) {
        clearSearchBtn.classList.remove('hidden');
        searchResultsBox.classList.remove('hidden');
        
        try {
          const channelsSnap = await getDocs(collection(db, 'channels'));
          const allChannels = [];
          channelsSnap.forEach(docSnap => {
            const chData = docSnap.data();
            if (chData.isPublic !== false) {
              allChannels.push(chData);
            }
          });
          
          const filtered = allChannels.filter(ch => 
            ch.channelName.toLowerCase().includes(queryStr) || 
            ch.username.toLowerCase().includes(queryStr)
          );
          
          renderSearchResults(filtered);
        } catch (err) {
          console.error("Error searching channels: ", err);
        }
      } else {
        clearSearchBtn.classList.add('hidden');
        searchResultsBox.classList.add('hidden');
        searchResultsBox.innerHTML = '';
      }
    });

    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearSearchBtn.classList.add('hidden');
      searchResultsBox.classList.add('hidden');
      searchResultsBox.innerHTML = '';
    });
  }

  // Close search list if user clicks outside
  document.addEventListener('click', (e) => {
    if (searchResultsBox && !e.target.closest('.clay-search-container')) {
      searchResultsBox.classList.add('hidden');
    }
  });

  // Public channel modal tab toggles
  const pubVlogsBtn = document.getElementById('pubChannelVlogsTabBtn');
  const pubBlogsBtn = document.getElementById('pubChannelBlogsTabBtn');
  const pubVlogsList = document.getElementById('pubChannelVlogsList');
  const pubBlogsList = document.getElementById('pubChannelBlogsList');

  if (pubVlogsBtn && pubBlogsBtn && pubVlogsList && pubBlogsList) {
    pubVlogsBtn.addEventListener('click', () => {
      pubVlogsBtn.classList.add('active');
      pubBlogsBtn.classList.remove('active');
      pubVlogsList.classList.add('active-sub-view');
      pubBlogsList.classList.remove('active-sub-view');
    });

    pubBlogsBtn.addEventListener('click', () => {
      pubBlogsBtn.classList.add('active');
      pubVlogsBtn.classList.remove('active');
      pubBlogsList.classList.add('active-sub-view');
      pubVlogsList.classList.remove('active-sub-view');
    });
  }

  const closePubChannelModal = document.getElementById('closePublicChannelModal');
  if (closePubChannelModal) {
    closePubChannelModal.addEventListener('click', () => {
      const modal = document.getElementById('publicChannelModal');
      if (modal) modal.classList.add('hidden');
    });
  }
}

// --- Like Content Logic ---
function toggleLikeVlog(id) {
  if (!state.userChannel) {
    alert("Please create a channel in the Profile tab first to like vlogs! 🎬");
    return;
  }
  const vlog = state.vlogs.find(v => v.id === id);
  if (!vlog) return;

  const liked = !state.channelLikes[id];
  state.channelLikes[id] = liked;
  localStorage.setItem('vlogydays_channelLikes', JSON.stringify(state.channelLikes));

  const incrementValue = liked ? 1 : -1;
  const vlogRef = doc(db, 'vlogs', id);
  
  updateDoc(vlogRef, {
    likes: increment(incrementValue)
  }).catch(err => {
    console.error("Error updating likes: ", err);
  });

  if (state.currentPlayingVlog && state.currentPlayingVlog.id === id) {
    state.currentPlayingVlog.likes += incrementValue;
    const countEl = document.getElementById('vlogLikeCount');
    if (countEl) countEl.innerText = state.currentPlayingVlog.likes;
    const btn = document.getElementById('vlogLikeBtn');
    if (btn) {
      if (liked) {
        btn.classList.add('liked');
        btn.querySelector('i').className = 'fa-solid fa-heart';
      } else {
        btn.classList.remove('liked');
        btn.querySelector('i').className = 'fa-regular fa-heart';
      }
    }
  }
}

// --- Upload Logic ---
function handleVlogUpload(e) {
  e.preventDefault();
  if (!state.userChannel) return;

  const titleEl = document.getElementById('vlogTitle');
  const durationEl = document.getElementById('vlogDuration');
  const descEl = document.getElementById('vlogDesc');
  const checkedTemplate = document.querySelector('input[name="videoTemplate"]:checked');
  const fileInput = document.getElementById('vlogVideoFile');
  
  const uploadForm = document.getElementById('uploadVlogForm');
  const uploadBtn = uploadForm ? uploadForm.querySelector('button[type="submit"]') : null;

  const title = titleEl ? titleEl.value.trim() : "";
  const mockDuration = durationEl ? durationEl.value : "0:30";
  const description = descEl ? descEl.value.trim() : "";
  const template = checkedTemplate ? checkedTemplate.value : "sunset";

  const setButtonState = (disabled, text) => {
    if (uploadBtn) {
      uploadBtn.disabled = disabled;
      if (text) {
        uploadBtn.innerHTML = text;
      } else {
        uploadBtn.innerHTML = `Upload Vlog <i class="fa-solid fa-cloud-arrow-up"></i>`;
      }
    }
  };

  const saveVlog = (videoUrl, actualDuration) => {
    const finalDuration = actualDuration || mockDuration;
    const newVlog = {
      title,
      creator: state.userChannel.channelName,
      creatorAvatar: state.userChannel.avatar,
      views: 0,
      likes: 0,
      duration: finalDuration,
      template,
      description,
      comments: [],
      ownerUid: auth.currentUser ? auth.currentUser.uid : 'anonymous',
      createdAt: new Date().toISOString()
    };
    if (videoUrl) {
      newVlog.videoUrl = videoUrl;
    }

    const vlogId = 'vlog-' + Date.now();
    setDoc(doc(db, 'vlogs', vlogId), newVlog)
      .then(async () => {
        if (uploadForm) uploadForm.reset();
        setButtonState(false, null);
        
        state.userChannel.lastUploadDate = new Date().toDateString();
        await updateDoc(doc(db, 'channels', state.userChannel.channelName), {
          lastUploadDate: state.userChannel.lastUploadDate
        });
        localStorage.setItem('vlogydays_userChannel', JSON.stringify(state.userChannel));

        alert('Vlog successfully uploaded! 🎉 It is now available on your profile and explore feed.');

        updateProfileDisplays();
        const myContentTab = document.querySelector('[data-tab="myContentTab"]');
        if (myContentTab) myContentTab.click();
        const subContentVlogsBtn = document.getElementById('subContentVlogs');
        if (subContentVlogsBtn) subContentVlogsBtn.click();
      })
      .catch(err => {
        console.error("Vlog upload error: ", err);
        setButtonState(false, null);
        alert("Failed to upload vlog: " + err.message);
      });
  };

  if (fileInput && fileInput.files && fileInput.files[0]) {
    const file = fileInput.files[0];
    setButtonState(true, `Reading Video... <i class="fa-solid fa-circle-notch fa-spin"></i>`);

    // Extract video duration using temporary video element
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.src = URL.createObjectURL(file);
    
    const startStorageUpload = (actualDurationStr) => {
      try {
        setButtonState(true, `Uploading Video: 0% <i class="fa-solid fa-spinner fa-spin"></i>`);
        const storageRef = ref(storage, 'vlogs/' + Date.now() + '_' + file.name.replace(/\s+/g, '_'));
        const uploadTask = uploadBytesResumable(storageRef, file);

        uploadTask.on('state_changed', 
          (snapshot) => {
            const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
            setButtonState(true, `Uploading Video: ${Math.round(progress)}% <i class="fa-solid fa-spinner fa-spin"></i>`);
          }, 
          (error) => {
            console.error("Storage upload failed: ", error);
            setButtonState(false, null);
            alert("Failed to upload video to Storage: " + error.message + "\n\n(Tip: Make sure you have enabled Storage in your Firebase Console and set its rules to public/authenticated read/write!)");
          }, 
          () => {
            getDownloadURL(uploadTask.snapshot.ref).then((downloadURL) => {
              saveVlog(downloadURL, actualDurationStr);
            }).catch(err => {
              console.error("Failed to get download URL: ", err);
              setButtonState(false, null);
              alert("Failed to retrieve uploaded video URL: " + err.message);
            });
          }
        );
      } catch (err) {
        console.error("Firebase Storage init error: ", err);
        setButtonState(false, null);
        alert("Failed to initialize upload: " + err.message);
      }
    };

    tempVideo.onloadedmetadata = () => {
      URL.revokeObjectURL(tempVideo.src);
      const durationSecs = tempVideo.duration;
      const minutes = Math.floor(durationSecs / 60);
      const seconds = Math.floor(durationSecs % 60);
      const actualDurationStr = `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
      startStorageUpload(actualDurationStr);
    };
    
    tempVideo.onerror = () => {
      URL.revokeObjectURL(tempVideo.src);
      startStorageUpload(mockDuration);
    };
  } else {
    saveVlog(null, null);
  }
}

function handleBlogUpload(e) {
  e.preventDefault();
  if (!state.userChannel) return;

  const titleEl = document.getElementById('blogTitle');
  const categoryEl = document.getElementById('blogCategory');
  const contentEl = document.getElementById('blogContent');
  const checkedCover = document.querySelector('input[name="coverTheme"]:checked');

  const title = titleEl ? titleEl.value.trim() : "";
  const category = categoryEl ? categoryEl.value.trim() : "General";
  const content = contentEl ? contentEl.value.trim() : "";
  const cover = checkedCover ? checkedCover.value : "clay-pink-gradient";

  const formattedContent = content
    .split('\n\n')
    .map(para => `<p>${para.replace(/\n/g, '<br>')}</p>`)
    .join('');

  const newBlog = {
    title,
    category,
    cover,
    creator: state.userChannel.channelName,
    creatorAvatar: state.userChannel.avatar,
    date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    content: formattedContent,
    comments: [],
    ownerUid: auth.currentUser ? auth.currentUser.uid : 'anonymous',
    createdAt: new Date().toISOString()
  };

  const blogId = 'blog-' + Date.now();
  setDoc(doc(db, 'blogs', blogId), newBlog)
    .then(async () => {
      const uploadForm = document.getElementById('uploadBlogForm');
      if (uploadForm) uploadForm.reset();

      state.userChannel.lastUploadDate = new Date().toDateString();
      await updateDoc(doc(db, 'channels', state.userChannel.channelName), {
        lastUploadDate: state.userChannel.lastUploadDate
      });
      localStorage.setItem('vlogydays_userChannel', JSON.stringify(state.userChannel));

      alert('Blog post published! ✍️ Read it on your channel and the blog feed.');

      updateProfileDisplays();
      const myContentTab = document.querySelector('[data-tab="myContentTab"]');
      if (myContentTab) myContentTab.click();
      const subContentBlogsBtn = document.getElementById('subContentBlogs');
      if (subContentBlogsBtn) subContentBlogsBtn.click();
    })
    .catch(err => {
      console.error("Blog upload error: ", err);
      alert("Failed to publish blog: " + err.message);
    });
}

// --- Customise Profile Modal Logics ---
function openCustomizeModal() {
  if (!state.userChannel) return;

  const usernameInput = document.getElementById('editUsername');
  if (usernameInput) usernameInput.value = state.userChannel.username;
  const channelNameInput = document.getElementById('editChannelName');
  if (channelNameInput) channelNameInput.value = state.userChannel.channelName;
  const bioInput = document.getElementById('editBio');
  if (bioInput) bioInput.value = state.userChannel.bio || '';
  const visibilityInput = document.getElementById('editVisibility');
  if (visibilityInput) visibilityInput.checked = state.userChannel.isPublic !== false;

  const currentAvatarRadio = document.querySelector(`input[name="editAvatarSelect"][value="${state.userChannel.avatar}"]`);
  if (currentAvatarRadio) currentAvatarRadio.checked = true;

  const currentBannerRadio = document.querySelector(`input[name="editBannerSelect"][value="${state.userChannel.banner}"]`);
  if (currentBannerRadio) currentBannerRadio.checked = true;

  const customizeModal = document.getElementById('customizeModal');
  if (customizeModal) customizeModal.classList.remove('hidden');
}

function closeCustomizeModal() {
  const modal = document.getElementById('customizeModal');
  if (modal) modal.classList.add('hidden');
}

function handleProfileUpdate(e) {
  e.preventDefault();
  if (!state.userChannel) return;

  const editUsernameInput = document.getElementById('editUsername');
  const editChannelNameInput = document.getElementById('editChannelName');
  const editBioInput = document.getElementById('editBio');
  const editVisibilityInput = document.getElementById('editVisibility');
  
  const editUsername = editUsernameInput ? editUsernameInput.value.trim() : "";
  const editChannelName = editChannelNameInput ? editChannelNameInput.value.trim().replace(/\s+/g, '') : "";
  const editBio = editBioInput ? editBioInput.value.trim() : "";
  
  const checkedAvatar = document.querySelector('input[name="editAvatarSelect"]:checked');
  const editAvatar = checkedAvatar ? checkedAvatar.value : 'avatar1';
  const checkedBanner = document.querySelector('input[name="editBannerSelect"]:checked');
  const editBanner = checkedBanner ? checkedBanner.value : 'banner-lavender';
  
  const editVisibility = editVisibilityInput ? editVisibilityInput.checked : true;
  const fileInput = document.getElementById('editAvatarFile');

  const oldChannelName = state.userChannel.channelName;

  const saveUpdatedProfile = async (avatarValue) => {
    try {
      const oldChannelRef = doc(db, 'channels', oldChannelName);
      
      if (oldChannelName !== editChannelName) {
        const newChannelRef = doc(db, 'channels', editChannelName);
        const testDoc = await getDoc(newChannelRef);
        if (testDoc.exists()) {
          alert("The new channel name is already taken! Please choose another.");
          return;
        }

        const updatedChannel = {
          ...state.userChannel,
          username: editUsername,
          channelName: editChannelName,
          bio: editBio,
          avatar: avatarValue,
          banner: editBanner,
          isPublic: editVisibility
        };
        await setDoc(newChannelRef, updatedChannel);
        await deleteDoc(oldChannelRef);
        state.userChannel = updatedChannel;
      } else {
        const updatedFields = {
          username: editUsername,
          bio: editBio,
          avatar: avatarValue,
          banner: editBanner,
          isPublic: editVisibility
        };
        await updateDoc(oldChannelRef, updatedFields);
        state.userChannel = {
          ...state.userChannel,
          ...updatedFields
        };
      }

      localStorage.setItem('vlogydays_userChannel', JSON.stringify(state.userChannel));

      // Cascade channel updates to existing vlogs/blogs in Firestore
      const vlogsToUpdate = state.vlogs.filter(v => v.creator === oldChannelName);
      for (const vlog of vlogsToUpdate) {
        await updateDoc(doc(db, 'vlogs', vlog.id), {
          creator: editChannelName,
          creatorAvatar: avatarValue
        });
      }

      const blogsToUpdate = state.blogs.filter(b => b.creator === oldChannelName);
      for (const blog of blogsToUpdate) {
        await updateDoc(doc(db, 'blogs', blog.id), {
          creator: editChannelName,
          creatorAvatar: avatarValue
        });
      }

      updateProfileDisplays();
      closeCustomizeModal();
    } catch (err) {
      console.error("Profile update error: ", err);
      alert("Failed to update profile: " + err.message);
    }
  };

  if (fileInput && fileInput.files && fileInput.files[0]) {
    const reader = new FileReader();
    reader.onload = function(evt) {
      saveUpdatedProfile(evt.target.result);
      fileInput.value = ''; // clear input
    };
    reader.readAsDataURL(fileInput.files[0]);
  } else {
    saveUpdatedProfile(state.userChannel.avatar.startsWith('data:') ? state.userChannel.avatar : editAvatar);
  }
}

// --- Blog Reader Modal Logics ---
function openBlogReader(blog) {
  state.currentReadingBlog = blog;
  
  const catEl = document.getElementById('modalBlogCategory');
  if (catEl) catEl.innerText = blog.category;
  const titleEl = document.getElementById('modalBlogTitle');
  if (titleEl) titleEl.innerText = blog.title;
  const authorEl = document.getElementById('modalBlogAuthorName');
  if (authorEl) authorEl.innerText = blog.creator;
  const dateEl = document.getElementById('modalBlogDate');
  if (dateEl) dateEl.innerText = blog.date;
  
  // Set author avatar
  const avatarClass = avatarClassMap[blog.creatorAvatar] || 'option-1';
  const authorAvatarEl = document.getElementById('modalBlogAuthorAvatar');
  if (authorAvatarEl) authorAvatarEl.className = `author-avatar ${avatarClass}`;

  // Cover Theme
  const coverDiv = document.getElementById('modalBlogCover');
  if (coverDiv) coverDiv.className = `blog-modal-cover ${blog.cover}`;

  // Blog Body Content
  const bodyEl = document.getElementById('modalBlogBody');
  if (bodyEl) bodyEl.innerHTML = blog.content;

  renderBlogComments();
  
  const blogModal = document.getElementById('blogModal');
  if (blogModal) blogModal.classList.remove('hidden');
}

function closeBlogReader() {
  const blogModal = document.getElementById('blogModal');
  if (blogModal) blogModal.classList.add('hidden');
  state.currentReadingBlog = null;
}

function closeBlogModal() {
  closeBlogReader();
}

function renderBlogComments() {
  if (!state.currentReadingBlog) return;

  const countSpan = document.getElementById('modalBlogCommentCount');
  if (countSpan) countSpan.innerText = state.currentReadingBlog.comments ? state.currentReadingBlog.comments.length : 0;

  const container = document.getElementById('blogCommentsList');
  if (!container) return;
  container.innerHTML = '';

  if (!state.currentReadingBlog.comments || state.currentReadingBlog.comments.length === 0) {
    container.innerHTML = `<p class="no-comments" style="text-align: center; color: var(--text-muted); padding: 15px 0; font-size: 0.85rem;">No comments yet. Write the first comment!</p>`;
    return;
  }

  state.currentReadingBlog.comments.forEach(comment => {
    const avatarClass = avatarClassMap[comment.avatar] || 'option-1';
    const commentItem = document.createElement('div');
    commentItem.className = 'comment-item';
    commentItem.innerHTML = `
      <div class="avatar-mini ${avatarClass}"></div>
      <div class="comment-content">
        <div class="comment-header-row">
          <span class="comment-author">${comment.author}</span>
          <span class="comment-time">${comment.time}</span>
        </div>
        <p class="comment-body">${comment.content}</p>
      </div>
    `;
    container.appendChild(commentItem);
  });
}

function handleBlogCommentSubmit(e) {
  e.preventDefault();
  if (!state.userChannel) {
    alert("Please create a channel in the Profile tab first to comment! 💬");
    return;
  }
  if (!state.currentReadingBlog || !state.userChannel) return;

  const commentInput = document.getElementById('blogCommentInput');
  if (!commentInput) return;
  const commentText = commentInput.value.trim();
  if (!commentText) return;

  const newComment = {
    author: state.userChannel.channelName,
    avatar: state.userChannel.avatar,
    content: commentText,
    time: 'Just now'
  };

  const blogRef = doc(db, 'blogs', state.currentReadingBlog.id);
  updateDoc(blogRef, {
    comments: arrayUnion(newComment)
  })
  .then(() => {
    commentInput.value = '';
  })
  .catch(err => {
    console.error("Comment submit error: ", err);
    alert("Failed to add comment: " + err.message);
  });
}

// --- Vlog Player Modal Logics ---
function openVlogPlayer(vlog) {
  state.currentPlayingVlog = vlog;

  const titleEl = document.getElementById('modalVlogTitle');
  if (titleEl) titleEl.innerText = vlog.title;
  const authorEl = document.getElementById('modalVlogAuthorName');
  if (authorEl) authorEl.innerText = vlog.creator;
  const viewsEl = document.getElementById('modalVlogViews');
  if (viewsEl) viewsEl.innerText = formatSubscribers(vlog.views) + ' views';
  const descEl = document.getElementById('modalVlogDesc');
  if (descEl) descEl.innerText = vlog.description;

  // Likes setup
  const likeCountEl = document.getElementById('vlogLikeCount');
  if (likeCountEl) likeCountEl.innerText = vlog.likes;
  const likeBtn = document.getElementById('vlogLikeBtn');
  if (likeBtn) {
    const isLiked = state.channelLikes[vlog.id] === true;
    if (isLiked) {
      likeBtn.classList.add('liked');
      likeBtn.querySelector('i').className = 'fa-solid fa-heart';
    } else {
      likeBtn.classList.remove('liked');
      likeBtn.querySelector('i').className = 'fa-regular fa-heart';
    }
  }

  // Increment views in Firestore
  vlog.views++;
  updateDoc(doc(db, 'vlogs', vlog.id), {
    views: increment(1)
  }).catch(e => console.warn("Failed to increment view: ", e));
  
  if (viewsEl) viewsEl.innerText = formatSubscribers(vlog.views) + ' views';
  
  // Set author avatar
  const avatarClass = avatarClassMap[vlog.creatorAvatar] || 'option-1';
  const authorAvatarEl = document.getElementById('modalVlogAuthorAvatar');
  if (authorAvatarEl) authorAvatarEl.className = `author-avatar ${avatarClass}`;

  // Reset and load custom video player graphics
  const videoPlayer = document.getElementById('vlogVideoPlayer');
  if (videoPlayer) {
    videoPlayer.style.background = `radial-gradient(circle, rgba(255,255,255,0.05) 0%, rgba(0,0,0,0.85) 100%), linear-gradient(135deg, var(--accent-light) 0%, var(--card-bg) 100%)`;
  }
  
  // Handle Native Video Playback vs Mock Visualizer
  const nativeVideo = document.getElementById('vlogNativeVideo');
  const visualizerBars = document.querySelector('.video-visualizer-bars');

  state.playbackProgress = 0;
  state.isPlaying = false;
  clearInterval(state.playbackInterval);

  if (vlog.videoUrl) {
    // Show native video, hide mock visualizer
    if (nativeVideo) {
      nativeVideo.classList.remove('hidden');
      nativeVideo.src = vlog.videoUrl;
      nativeVideo.currentTime = 0;
      nativeVideo.onloadedmetadata = () => {
        state.playbackDuration = Math.round(nativeVideo.duration) || parseDuration(vlog.duration);
        updatePlayerUI();
      };
      nativeVideo.ontimeupdate = () => {
        state.playbackProgress = Math.floor(nativeVideo.currentTime);
        updatePlayerUI();
      };
      nativeVideo.onended = () => {
        state.isPlaying = false;
        updatePlayerUI();
      };
    }
    if (visualizerBars) visualizerBars.classList.add('hidden');
  } else {
    // Hide native video, show mock visualizer
    if (nativeVideo) {
      nativeVideo.classList.add('hidden');
      nativeVideo.src = "";
    }
    if (visualizerBars) visualizerBars.classList.remove('hidden');
    state.playbackDuration = parseDuration(vlog.duration);
  }

  updatePlayerUI();
  renderVlogComments();

  const vlogModal = document.getElementById('vlogModal');
  if (vlogModal) vlogModal.classList.remove('hidden');
}

function parseDuration(durationStr) {
  const parts = durationStr.split(':');
  if (parts.length === 2) {
    return (parseInt(parts[0], 10) * 60) + parseInt(parts[1], 10);
  }
  return 30; // fallback
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function updatePlayerUI() {
  const progressFill = document.getElementById('videoProgress');
  const timeDisplay = document.getElementById('videoTime');
  const playBtnIcon = document.querySelector('#videoPlayPauseBtn i');
  const visualizerBars = document.querySelector('.video-visualizer-bars');

  const progressPercent = (state.playbackProgress / state.playbackDuration) * 100;
  if (progressFill) progressFill.style.width = `${progressPercent}%`;

  if (timeDisplay) timeDisplay.innerText = `${formatTime(state.playbackProgress)} / ${formatTime(state.playbackDuration)}`;

  if (playBtnIcon) {
    if (state.isPlaying) {
      playBtnIcon.className = 'fa-solid fa-pause';
      if (visualizerBars) visualizerBars.classList.add('playing');
    } else {
      playBtnIcon.className = 'fa-solid fa-play';
      if (visualizerBars) visualizerBars.classList.remove('playing');
    }
  }
}

function toggleVideoPlay() {
  const nativeVideo = document.getElementById('vlogNativeVideo');
  const hasVideo = state.currentPlayingVlog && state.currentPlayingVlog.videoUrl;

  if (state.isPlaying) {
    state.isPlaying = false;
    if (hasVideo && nativeVideo) {
      nativeVideo.pause();
    } else {
      clearInterval(state.playbackInterval);
    }
  } else {
    state.isPlaying = true;
    if (hasVideo && nativeVideo) {
      nativeVideo.play().catch(err => {
        console.error("Native video play failed:", err);
        state.isPlaying = false;
        updatePlayerUI();
      });
    } else {
      state.playbackInterval = setInterval(() => {
        state.playbackProgress++;
        if (state.playbackProgress >= state.playbackDuration) {
          state.playbackProgress = state.playbackDuration;
          clearInterval(state.playbackInterval);
          state.isPlaying = false;
        }
        updatePlayerUI();
      }, 1000);
    }
  }
  updatePlayerUI();
}

// Close Vlog player
function closeVlogModal() {
  clearInterval(state.playbackInterval);
  state.isPlaying = false;
  
  const nativeVideo = document.getElementById('vlogNativeVideo');
  if (nativeVideo) {
    nativeVideo.pause();
    nativeVideo.src = "";
  }

  const vlogModal = document.getElementById('vlogModal');
  if (vlogModal) vlogModal.classList.add('hidden');
  state.currentPlayingVlog = null;
  renderVlogsFeed(); 
}

function renderVlogComments() {
  if (!state.currentPlayingVlog) return;

  const countSpan = document.getElementById('modalVlogCommentCount');
  if (countSpan) countSpan.innerText = state.currentPlayingVlog.comments ? state.currentPlayingVlog.comments.length : 0;

  const container = document.getElementById('vlogCommentsList');
  if (!container) return;
  container.innerHTML = '';

  if (!state.currentPlayingVlog.comments || state.currentPlayingVlog.comments.length === 0) {
    container.innerHTML = `<p class="no-comments" style="text-align: center; color: var(--text-muted); padding: 15px 0; font-size: 0.85rem;">No comments yet. Write the first comment!</p>`;
    return;
  }

  state.currentPlayingVlog.comments.forEach(comment => {
    const avatarClass = avatarClassMap[comment.avatar] || 'option-1';
    const commentItem = document.createElement('div');
    commentItem.className = 'comment-item';
    commentItem.innerHTML = `
      <div class="avatar-mini ${avatarClass}"></div>
      <div class="comment-content">
        <div class="comment-header-row">
          <span class="comment-author">${comment.author}</span>
          <span class="comment-time">${comment.time}</span>
        </div>
        <p class="comment-body">${comment.content}</p>
      </div>
    `;
    container.appendChild(commentItem);
  });
}

function handleVlogCommentSubmit(e) {
  e.preventDefault();
  if (!state.userChannel) {
    alert("Please create a channel in the Profile tab first to comment! 💬");
    return;
  }
  if (!state.currentPlayingVlog || !state.userChannel) return;

  const commentInput = document.getElementById('vlogCommentInput');
  if (!commentInput) return;
  const commentText = commentInput.value.trim();
  if (!commentText) return;

  const newComment = {
    author: state.userChannel.channelName,
    avatar: state.userChannel.avatar,
    content: commentText,
    time: 'Just now'
  };

  const vlogRef = doc(db, 'vlogs', state.currentPlayingVlog.id);
  updateDoc(vlogRef, {
    comments: arrayUnion(newComment)
  })
  .then(() => {
    commentInput.value = '';
  })
  .catch(err => {
    console.error("Comment submit error: ", err);
    alert("Failed to add comment: " + err.message);
  });
}

// Bind custom like inside vlog viewer
const vlogLikeBtn = document.getElementById('vlogLikeBtn');
if (vlogLikeBtn) {
  vlogLikeBtn.addEventListener('click', () => {
    if (state.currentPlayingVlog) {
      toggleLikeVlog(state.currentPlayingVlog.id);
    }
  });
}

// ==========================================================================
// REMINDER NOTIFICATIONS & SCHEDULING (Claymorphism fallbacks)
// ==========================================================================
function startNotificationInterval() {
  setInterval(() => {
    checkReminderScheduler();
  }, 60000);

  setTimeout(() => {
    checkReminderScheduler();
  }, 3000);
}

function checkReminderScheduler() {
  if (!state.reminderEnabled || !state.userChannel) return;

  const today = new Date().toDateString();
  if (state.userChannel.lastUploadDate === today) {
    return;
  }

  const now = new Date();
  const currentHours = String(now.getHours()).padStart(2, '0');
  const currentMins = String(now.getMinutes()).padStart(2, '0');
  const currentTimeStr = `${currentHours}:${currentMins}`;

  if (currentTimeStr === state.reminderTime) {
    triggerUploadReminder(false);
  }
}

function triggerUploadReminder(forceDisplay = false) {
  if (!state.userChannel && !forceDisplay) return;

  const channelName = state.userChannel ? state.userChannel.username : "Creator";
  const notificationMsg = `Hey ${channelName}! Don't forget to post your daily vlog or blog on Vlogydays! 🎬✍️`;

  if ("Notification" in window) {
    if (Notification.permission === "granted") {
      new Notification("Vlogydays Upload Alert", {
        body: notificationMsg,
        icon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="%238c72eb"/><path d="M30 40 L70 40 L70 70 L30 70 Z" fill="white"/></svg>'
      });
    } else if (Notification.permission !== "denied") {
      Notification.requestPermission().then(permission => {
        if (permission === "granted") {
          new Notification("Vlogydays Upload Alert", {
            body: notificationMsg
          });
        }
      });
    }
  }

  const toastText = document.getElementById('reminderText');
  if (toastText) {
    if (state.userChannel) {
      toastText.innerHTML = `Hey <strong>${state.userChannel.username}</strong>! Don't forget to upload your daily vlog/reel or write a blog post! Keep your channel active. 🎬✍️`;
    } else {
      toastText.innerHTML = `Hey creator! Don't forget to create a channel and upload your daily vlog or blog today! 🎬✍️`;
    }
  }

  const toast = document.getElementById('reminderToast');
  if (toast) {
    toast.classList.remove('hidden');
  }
  
  playMockNotificationSound();

  setTimeout(() => {
    hideReminderToast();
  }, 10000);
}

function hideReminderToast() {
  const toast = document.getElementById('reminderToast');
  if (toast) {
    toast.style.animation = 'fadeOut 0.3s ease forwards';
    setTimeout(() => {
      toast.classList.add('hidden');
      toast.style.animation = '';
    }, 300);
  }
}

function playMockNotificationSound() {
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    if (!audioContext) return;

    // Beep 1
    const osc1 = audioContext.createOscillator();
    const gain1 = audioContext.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(523.25, audioContext.currentTime); // C5
    gain1.gain.setValueAtTime(0.05, audioContext.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.3);
    
    osc1.connect(gain1);
    gain1.connect(audioContext.destination);
    osc1.start();
    osc1.stop(audioContext.currentTime + 0.3);

    // Beep 2 (cheerful chord)
    setTimeout(() => {
      const osc2 = audioContext.createOscillator();
      const gain2 = audioContext.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(659.25, audioContext.currentTime); // E5
      gain2.gain.setValueAtTime(0.05, audioContext.currentTime);
      gain2.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.4);
      osc2.connect(gain2);
      gain2.connect(audioContext.destination);
      osc2.start();
      osc2.stop(audioContext.currentTime + 0.4);
    }, 100);

  } catch(e) {
    console.log("Web Audio beep blocked or unsupported: ", e);
  }
}

function renderSearchResults(results) {
  const searchResultsBox = document.getElementById('channelSearchResults');
  if (!searchResultsBox) return;
  searchResultsBox.innerHTML = '';

  if (results.length === 0) {
    searchResultsBox.innerHTML = `<p style="text-align: center; color: var(--text-muted); font-size: 0.9rem; padding: 10px 0;">No channels match your query.</p>`;
    return;
  }

  results.forEach(ch => {
    const avatarClass = avatarClassMap[ch.avatar] || 'option-1';
    const row = document.createElement('div');
    row.className = 'channel-result-card';
    row.innerHTML = `
      <div class="channel-result-left">
        <div class="avatar-mini ${avatarClass}"></div>
        <div class="channel-result-info">
          <h4>${ch.username}</h4>
          <span>@${ch.channelName} • ${formatSubscribers(ch.subscribers)} subscribers</span>
        </div>
      </div>
      <button class="clay-btn clay-btn-secondary" style="padding: 6px 12px; font-size: 0.85rem; border-radius: 12px;">
        View <i class="fa-solid fa-arrow-right-to-bracket"></i>
      </button>
    `;
    
    row.querySelector('button').addEventListener('click', () => {
      searchResultsBox.classList.add('hidden');
      const searchInput = document.getElementById('channelSearchInput');
      if (searchInput) searchInput.value = '';
      const clearBtn = document.getElementById('clearSearchBtn');
      if (clearBtn) clearBtn.classList.add('hidden');
      openPublicChannel(ch);
    });
    
    searchResultsBox.appendChild(row);
  });
}

function openPublicChannel(ch) {
  const title = document.getElementById('pubChannelTitle');
  if (title) title.innerText = ch.username;
  const handle = document.getElementById('pubChannelHandle');
  if (handle) handle.innerText = '@' + ch.channelName;
  const bio = document.getElementById('pubChannelBio');
  if (bio) bio.innerText = ch.bio || 'This creator hasn\'t written a bio yet.';

  // Render avatar & banner colors
  const avatarEl = document.getElementById('pubChannelAvatar');
  if (avatarEl) renderAvatar(avatarEl, ch.avatar);
  const bannerEl = document.getElementById('pubChannelBanner');
  if (bannerEl) bannerEl.className = `profile-banner-clay ${ch.banner || 'banner-lavender'}`;

  // Filter content
  const creatorVlogs = state.vlogs.filter(v => v.creator === ch.channelName);
  const creatorBlogs = state.blogs.filter(b => b.creator === ch.channelName);

  const vlogCountEl = document.getElementById('pubChannelVlogCount');
  if (vlogCountEl) vlogCountEl.innerText = creatorVlogs.length;
  const blogCountEl = document.getElementById('pubChannelBlogCount');
  if (blogCountEl) blogCountEl.innerText = creatorBlogs.length;

  const followBtn = document.getElementById('pubFollowBtn');
  const notifyBtn = document.getElementById('pubNotifyBtn');
  const likeBtn = document.getElementById('pubLikeBtn');
  const msgBtn = document.getElementById('pubMessageBtn');
  const contactBtn = document.getElementById('pubContactBtn');

  const isOwnChannel = state.userChannel && ch.channelName === state.userChannel.channelName;

  // 1. Follow State
  const updateFollowUI = () => {
    if (!followBtn) return;
    const isFollowing = state.followedChannels.includes(ch.channelName);
    if (isFollowing) {
      followBtn.innerText = 'Following';
      followBtn.className = 'clay-btn clay-btn-secondary';
      const subsEl = document.getElementById('pubChannelSubs');
      if (subsEl) subsEl.innerText = formatSubscribers(ch.subscribers + 1);
    } else {
      followBtn.innerText = 'Follow';
      followBtn.className = 'clay-btn clay-btn-primary';
      const subsEl = document.getElementById('pubChannelSubs');
      if (subsEl) subsEl.innerText = formatSubscribers(ch.subscribers);
    }
  };
  
  if (followBtn) {
    if (isOwnChannel) {
      followBtn.innerText = 'Your Channel';
      followBtn.className = 'clay-btn clay-btn-secondary';
      followBtn.disabled = true;
      const subsEl = document.getElementById('pubChannelSubs');
      if (subsEl) subsEl.innerText = formatSubscribers(ch.subscribers);
    } else {
      followBtn.disabled = false;
      updateFollowUI();
      followBtn.onclick = () => {
        const idx = state.followedChannels.indexOf(ch.channelName);
        if (idx > -1) {
          state.followedChannels.splice(idx, 1);
        } else {
          state.followedChannels.push(ch.channelName);
        }
        localStorage.setItem('vlogydays_followed', JSON.stringify(state.followedChannels));
        updateFollowUI();
        updateProfileDisplays(); 
      };
    }
  }

  // 2. Bell Notification State
  const updateNotifyUI = () => {
    if (!notifyBtn) return;
    const isNotifying = state.channelNotify.includes(ch.channelName);
    const icon = notifyBtn.querySelector('i');
    if (icon) {
      if (isNotifying) {
        notifyBtn.classList.add('bell-active');
        icon.className = 'fa-solid fa-bell';
        icon.style.color = 'var(--accent-color)';
      } else {
        notifyBtn.classList.remove('bell-active');
        icon.className = 'fa-regular fa-bell';
        icon.style.color = '';
      }
    }
  };

  if (notifyBtn) {
    if (isOwnChannel) {
      notifyBtn.style.display = 'none';
    } else {
      notifyBtn.style.display = '';
      updateNotifyUI();
      notifyBtn.onclick = () => {
        const idx = state.channelNotify.indexOf(ch.channelName);
        if (idx > -1) {
          state.channelNotify.splice(idx, 1);
        } else {
          state.channelNotify.push(ch.channelName);
          alert(`Notifications turned ON for @${ch.channelName}! You will receive alerts when they upload. 🔔`);
        }
        localStorage.setItem('vlogydays_channelNotify', JSON.stringify(state.channelNotify));
        updateNotifyUI();
      };
    }
  }

  // 3. Like Channel State
  const updateLikeUI = () => {
    if (!likeBtn) return;
    const isLiked = state.channelLikes[ch.channelName] === true;
    const icon = likeBtn.querySelector('i');
    if (icon) {
      if (isLiked) {
        likeBtn.classList.add('active');
        icon.className = 'fa-solid fa-heart';
        icon.style.color = '#ff5c5c';
      } else {
        likeBtn.classList.remove('active');
        icon.className = 'fa-regular fa-heart';
        icon.style.color = '';
      }
    }
  };

  if (likeBtn) {
    if (isOwnChannel) {
      likeBtn.style.display = 'none';
    } else {
      likeBtn.style.display = '';
      updateLikeUI();
      likeBtn.onclick = () => {
        state.channelLikes[ch.channelName] = !state.channelLikes[ch.channelName];
        localStorage.setItem('vlogydays_channelLikes', JSON.stringify(state.channelLikes));
        updateLikeUI();
      };
    }
  }

  // 4. Contact Details
  if (contactBtn) {
    if (isOwnChannel) {
      contactBtn.style.display = 'none';
    } else {
      contactBtn.style.display = '';
      contactBtn.onclick = () => {
        let email = 'business@nomadlife.com';
        let phone = '+1 (555) 902-1234';
        let location = 'California, USA';

        if (ch.channelName === 'DesignByte') {
          email = 'hello@designbyte.io';
          phone = '+1 (555) 304-4567';
          location = 'London, UK';
        } else if (ch.channelName === 'MindfulVlogs') {
          email = 'zen@mindfulvlogs.com';
          phone = '+1 (555) 109-8800';
          location = 'Malibu, USA';
        } else if (state.userChannel && ch.channelName !== state.userChannel.channelName) {
          email = `contact@${ch.channelName.toLowerCase()}.com`;
          phone = '+1 (555) 880-9900';
          location = 'Remote, Planet Earth';
        }

        const emailEl = document.getElementById('contactEmail');
        if (emailEl) emailEl.innerText = email;
        const phoneEl = document.getElementById('contactPhone');
        if (phoneEl) phoneEl.innerText = phone;
        const locEl = document.getElementById('contactLocation');
        if (locEl) locEl.innerText = location;
        
        const modal = document.getElementById('contactModal');
        if (modal) modal.classList.remove('hidden');
      };
    }
  }

  // 5. Message Direct Chat Modal
  if (msgBtn) {
    if (isOwnChannel) {
      msgBtn.style.display = 'none';
    } else {
      msgBtn.style.display = '';
      msgBtn.onclick = () => {
        openDirectChat(ch);
      };
    }
  }

  const vlogsList = document.getElementById('pubChannelVlogsList');
  const blogsList = document.getElementById('pubChannelBlogsList');

  // Vlogs
  if (vlogsList) {
    vlogsList.innerHTML = '';
    if (creatorVlogs.length === 0) {
      vlogsList.innerHTML = `<p class="no-content" style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 30px 0;">This channel hasn't uploaded any vlogs yet.</p>`;
    } else {
      creatorVlogs.forEach(v => {
        const card = document.createElement('div');
        card.className = `my-vlog-thumb color-${v.template}`;
        card.innerHTML = `
          <div class="thumb-overlay"></div>
          <span class="play-badge-thumb"><i class="fa-solid fa-play"></i></span>
          <h4>${v.title}</h4>
          <span>${v.views} views • ${v.duration}</span>
        `;
        card.addEventListener('click', () => {
          const pubModal = document.getElementById('publicChannelModal');
          if (pubModal) pubModal.classList.add('hidden');
          openVlogPlayer(v);
        });
        vlogsList.appendChild(card);
      });
    }
  }

  // Blogs
  if (blogsList) {
    blogsList.innerHTML = '';
    if (creatorBlogs.length === 0) {
      blogsList.innerHTML = `<p class="no-content" style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 30px 0;">This channel hasn't published any blogs yet.</p>`;
    } else {
      creatorBlogs.forEach(b => {
        const card = document.createElement('div');
        card.className = `my-blog-thumb ${b.cover}`;
        card.innerHTML = `
          <div class="thumb-overlay" style="background: linear-gradient(0deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0) 80%);"></div>
          <span class="play-badge-thumb" style="background: rgba(255,255,255,0.3);"><i class="fa-solid fa-book"></i></span>
          <h4>${b.title}</h4>
          <span>Category: ${b.category} • ${b.date}</span>
        `;
        card.addEventListener('click', () => {
          const pubModal = document.getElementById('publicChannelModal');
          if (pubModal) pubModal.classList.add('hidden');
          openBlogReader(b);
        });
        blogsList.appendChild(card);
      });
    }
  }

  const pubVlogsTabBtn = document.getElementById('pubChannelVlogsTabBtn');
  if (pubVlogsTabBtn) pubVlogsTabBtn.click();
  const pubModal = document.getElementById('publicChannelModal');
  if (pubModal) pubModal.classList.remove('hidden');
}

// --- Direct Chat Logic ---
let chatUnsubscribe = null;

function getChatId(channel1, channel2) {
  return [channel1, channel2].sort().join('_');
}

function openDirectChat(ch) {
  if (!state.userChannel) {
    alert("Please create a channel in the Profile tab first to send direct messages! ✉️");
    return;
  }

  const titleEl = document.getElementById('chatCreatorTitle');
  if (titleEl) titleEl.innerText = ch.username;
  const avatarEl = document.getElementById('chatCreatorAvatar');
  if (avatarEl) renderAvatar(avatarEl, ch.avatar);

  const chatId = getChatId(state.userChannel.channelName, ch.channelName);
  const chatRef = doc(db, 'chats', chatId);

  if (chatUnsubscribe) chatUnsubscribe();

  chatUnsubscribe = onSnapshot(chatRef, async (docSnap) => {
    if (!docSnap.exists()) {
      let defaultWelcome = `Hello! Welcome to my channel. Send a message to chat! 👋`;
      if (ch.channelName === 'NomadLife') {
        defaultWelcome = "Hey! Welcome to NomadLife. What's on your mind? 🗺️✈️";
      } else if (ch.channelName === 'DesignByte') {
        defaultWelcome = "Hey there! Ready to build some amazing claymorphism UI? 💻🎨";
      } else if (ch.channelName === 'MindfulVlogs') {
        defaultWelcome = "Welcome, peaceful soul. I hope you are having a calm day. 🧘‍♂️🌊";
      }
      
      const initialData = {
        participants: [state.userChannel.channelName, ch.channelName],
        messages: [
          { sender: 'creator', text: defaultWelcome, time: 'Just now', timestamp: Date.now() }
        ]
      };
      await setDoc(chatRef, initialData);
      state.chats[ch.channelName] = initialData.messages;
    } else {
      state.chats[ch.channelName] = docSnap.data().messages || [];
    }

    renderChatMessages(ch.channelName);
  }, (err) => {
    console.warn("Chats snapshot stream error: ", err);
  });

  const chatForm = document.getElementById('chatSendForm');
  if (chatForm) {
    chatForm.onsubmit = async (e) => {
      e.preventDefault();
      const input = document.getElementById('chatMessageInput');
      if (!input) return;
      const text = input.value.trim();
      if (!text) return;

      const userMsg = { 
        sender: 'user', 
        text: text, 
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        timestamp: Date.now() 
      };

      await updateDoc(chatRef, {
        messages: arrayUnion(userMsg)
      });
      input.value = '';

      const isMock = ['NomadLife', 'DesignByte', 'MindfulVlogs'].includes(ch.channelName);
      if (isMock) {
        setTimeout(async () => {
          let replyText = "Thanks for checking out my content! I will get back to you soon. 😊";
          if (ch.channelName === 'NomadLife') {
            replyText = "That sounds epic! I'm currently editing my next travel reel. Stay tuned! ✈️";
          } else if (ch.channelName === 'DesignByte') {
            replyText = "Thanks for the message! I'm prototyping some new neomorphic layouts today. 🎨";
          } else if (ch.channelName === 'MindfulVlogs') {
            replyText = "Sending calm vibes. Remember to take a deep breath today. 🧘‍♂️";
          }
          
          const creatorMsg = { 
            sender: 'creator', 
            text: replyText, 
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            timestamp: Date.now() 
          };

          await updateDoc(chatRef, {
            messages: arrayUnion(creatorMsg)
          });
          
          playMockNotificationSound();
        }, 1200);
      }
    };
  }

  const chatModal = document.getElementById('chatModal');
  if (chatModal) chatModal.classList.remove('hidden');
}

function renderChatMessages(channelName) {
  const list = document.getElementById('chatMessagesList');
  if (!list) return;
  list.innerHTML = '';
  
  const messages = state.chats[channelName] || [];
  messages.forEach(msg => {
    const row = document.createElement('div');
    row.className = `chat-msg-row ${msg.sender === 'user' ? 'sent' : 'received'}`;
    row.innerHTML = `
      <div class="msg-bubble">${msg.text}</div>
    `;
    list.appendChild(row);
  });
  
  list.scrollTop = list.scrollHeight;
}

// --- Utils ---
function stripHTML(html) {
  const tmp = document.createElement("DIV");
  tmp.innerHTML = html;
  return tmp.textContent || tmp.innerText || "";
}

// --- Document Loaded Bootloader ---
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initApp();
  });
} else {
  initApp();
}
