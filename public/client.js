const socket = io();

const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const setTrackBtn = document.getElementById('setTrackBtn');
const roomIdInput = document.getElementById('roomIdInput');
const trackUrlInput = document.getElementById('trackUrlInput');
const statusEl = document.getElementById('status');
const trackStatusEl = document.getElementById('trackStatus');
const roomSection = document.getElementById('roomSection');
const roomIdLabel = document.getElementById('roomIdLabel');
const audioPlayer = document.getElementById('audioPlayer');
const youtubePlayerContainer = document.getElementById('youtubePlayer');

let currentRoomId = null;
let currentPlayerType = null;
let isSyncingFromServer = false;
let ytPlayer = null;
let youtubeAPIReady = false;

function showStatus(message) {
  statusEl.textContent = message;
}

function showTrackStatus(message) {
  trackStatusEl.textContent = message;
}

function determinePlayerType(url) {
  if (!url) return 'unsupported';
  const lower = url.toLowerCase();
  const audioExts = ['.mp3', '.ogg', '.wav', '.m4a', '.aac'];
  if (audioExts.some((ext) => lower.endsWith(ext))) {
    return 'html5-audio';
  }

  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtube.com') && parsed.searchParams.get('v')) {
      return 'youtube';
    }
    if (parsed.hostname === 'youtu.be' && parsed.pathname.length > 1) {
      return 'youtube';
    }
  } catch (err) {
    // Not a full URL, fall back to ID check below
  }

  if (/^[a-zA-Z0-9_-]{11}$/.test(url)) {
    return 'youtube';
  }

  return 'unsupported';
}

function extractYouTubeVideoId(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'youtu.be') {
      return parsed.pathname.replace('/', '');
    }
    if (parsed.hostname.includes('youtube.com')) {
      return parsed.searchParams.get('v');
    }
  } catch (err) {
    // Not a full URL, maybe an ID
  }

  if (/^[a-zA-Z0-9_-]{11}$/.test(url)) {
    return url;
  }
  return null;
}

function showRoomSection(roomId) {
  currentRoomId = roomId;
  roomIdLabel.textContent = roomId;
  roomSection.classList.remove('hidden');
  setTrackBtn.disabled = false;
}

function hidePlayers() {
  audioPlayer.classList.add('hidden');
  youtubePlayerContainer.classList.add('hidden');
}

function resetPlayers() {
  audioPlayer.pause();
  audioPlayer.removeAttribute('src');
  audioPlayer.load();

  if (ytPlayer) {
    ytPlayer.stopVideo();
  }
}

function loadTrack({ trackUrl, playerType, currentTime = 0 }) {
  currentPlayerType = playerType;
  resetPlayers();
  hidePlayers();

  if (playerType === 'html5-audio') {
    audioPlayer.src = trackUrl;
    audioPlayer.currentTime = 0;
    audioPlayer.classList.remove('hidden');
    const setTimeOnce = () => {
      audioPlayer.currentTime = currentTime || 0;
      audioPlayer.removeEventListener('loadedmetadata', setTimeOnce);
    };
    audioPlayer.addEventListener('loadedmetadata', setTimeOnce);
    audioPlayer.pause();
    showTrackStatus('Track loaded as audio.');
  } else if (playerType === 'youtube') {
    const videoId = extractYouTubeVideoId(trackUrl);
    if (!videoId) {
      showTrackStatus('Could not parse YouTube video ID.');
      return;
    }
    youtubePlayerContainer.classList.remove('hidden');
    ensureYouTubePlayer(videoId, currentTime);
    showTrackStatus('YouTube track ready.');
  } else {
    showTrackStatus('This link type is not directly supported. Please use a direct audio URL or YouTube link.');
  }
}

function ensureYouTubePlayer(videoId, currentTime) {
  if (ytPlayer) {
    ytPlayer.loadVideoById(videoId);
    ytPlayer.seekTo(currentTime || 0, true);
    ytPlayer.pauseVideo();
    return;
  }

  const createPlayer = () => {
    ytPlayer = new YT.Player('youtubePlayer', {
      videoId,
      playerVars: {
        playsinline: 1,
      },
      events: {
        onReady: (event) => {
          event.target.seekTo(currentTime || 0, true);
          event.target.pauseVideo();
        },
        onStateChange: onYouTubeStateChange,
      },
    });
  };

  if (youtubeAPIReady) {
    createPlayer();
  } else {
    const interval = setInterval(() => {
      if (youtubeAPIReady && window.YT && window.YT.Player) {
        clearInterval(interval);
        createPlayer();
      }
    }, 100);
  }
}

function onYouTubeStateChange(event) {
  if (isSyncingFromServer) return;

  const state = event.data;
  const currentTime = event.target.getCurrentTime();
  if (state === YT.PlayerState.PLAYING) {
    emitPlayerAction('play', currentTime);
  } else if (state === YT.PlayerState.PAUSED) {
    emitPlayerAction('pause', currentTime);
  } else if (state === YT.PlayerState.BUFFERING) {
    emitPlayerAction('seek', currentTime);
  }
}

window.onYouTubeIframeAPIReady = () => {
  youtubeAPIReady = true;
};

function emitPlayerAction(action, currentTime) {
  if (!currentRoomId) return;
  socket.emit('player-action', { roomId: currentRoomId, action, currentTime });
}

createRoomBtn.addEventListener('click', () => {
  socket.emit('create-room', ({ roomId }) => {
    showRoomSection(roomId);
    showStatus(`Room created. Share this ID: ${roomId}`);
    showTrackStatus('');
  });
});

joinRoomBtn.addEventListener('click', () => {
  const roomId = roomIdInput.value.trim();
  if (!roomId) {
    showStatus('Please enter a room ID');
    return;
  }

  socket.emit('join-room', { roomId }, (response) => {
    if (response.error) {
      showStatus(response.error);
      return;
    }

    showRoomSection(response.roomId);
    showStatus('Joined room.');
    showTrackStatus('');

    const state = response.state || {};
    if (state.trackUrl && state.playerType) {
      loadTrack({
        trackUrl: state.trackUrl,
        playerType: state.playerType,
        currentTime: state.currentTime || 0,
      });
    }
  });
});

setTrackBtn.addEventListener('click', () => {
  if (!currentRoomId) {
    showTrackStatus('Create or join a room first.');
    return;
  }

  const trackUrl = trackUrlInput.value.trim();
  if (!trackUrl) {
    showTrackStatus('Please paste a URL');
    return;
  }

  const playerType = determinePlayerType(trackUrl);
  socket.emit('set-track', { roomId: currentRoomId, trackUrl, playerType });
  showTrackStatus(`Track set for room. Player type: ${playerType}`);
});

socket.on('load-track', ({ trackUrl, playerType, currentTime }) => {
  loadTrack({ trackUrl, playerType, currentTime });
});

socket.on('sync-state', ({ action, currentTime }) => {
  if (!currentPlayerType) return;

  isSyncingFromServer = true;

  if (currentPlayerType === 'html5-audio') {
    const diff = Math.abs(audioPlayer.currentTime - currentTime);
    if (diff > 0.5) {
      audioPlayer.currentTime = currentTime;
    }
    if (action === 'play') {
      audioPlayer.play().catch(() => {});
    } else if (action === 'pause') {
      audioPlayer.pause();
    } else if (action === 'seek') {
      audioPlayer.currentTime = currentTime;
    }
  } else if (currentPlayerType === 'youtube' && ytPlayer) {
    const diff = Math.abs((ytPlayer.getCurrentTime() || 0) - currentTime);
    if (diff > 0.5) {
      ytPlayer.seekTo(currentTime, true);
    }

    if (action === 'play') {
      ytPlayer.playVideo();
    } else if (action === 'pause') {
      ytPlayer.pauseVideo();
    } else if (action === 'seek') {
      ytPlayer.seekTo(currentTime, true);
    }
  }

  setTimeout(() => {
    isSyncingFromServer = false;
  }, 200);
});

audioPlayer.addEventListener('play', () => {
  if (isSyncingFromServer) return;
  emitPlayerAction('play', audioPlayer.currentTime);
});

audioPlayer.addEventListener('pause', () => {
  if (isSyncingFromServer) return;
  emitPlayerAction('pause', audioPlayer.currentTime);
});

audioPlayer.addEventListener('seeking', () => {
  if (isSyncingFromServer) return;
  emitPlayerAction('seek', audioPlayer.currentTime);
});

audioPlayer.addEventListener('seeked', () => {
  if (isSyncingFromServer) return;
  emitPlayerAction('seek', audioPlayer.currentTime);
});
