const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static('public'));

const rooms = {};

function generateRoomId() {
  return crypto.randomBytes(3).toString('hex');
}

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  socket.on('create-room', (callback) => {
    const roomId = generateRoomId();
    rooms[roomId] = {
      trackUrl: null,
      playerType: null,
      isPlaying: false,
      currentTime: 0,
      lastUpdated: Date.now(),
    };

    socket.join(roomId);
    console.log(`Room created: ${roomId}`);

    if (typeof callback === 'function') {
      callback({ roomId, state: rooms[roomId] });
    }
  });

  socket.on('join-room', ({ roomId }, callback) => {
    const room = rooms[roomId];
    if (!room) {
      if (typeof callback === 'function') {
        callback({ error: 'Room not found' });
      }
      return;
    }

    socket.join(roomId);
    console.log(`Socket ${socket.id} joined room ${roomId}`);

    if (typeof callback === 'function') {
      callback({ roomId, state: room });
    }
  });

  socket.on('set-track', ({ roomId, trackUrl, playerType }) => {
    const room = rooms[roomId];
    if (!room) return;

    rooms[roomId] = {
      ...room,
      trackUrl,
      playerType,
      isPlaying: false,
      currentTime: 0,
      lastUpdated: Date.now(),
    };

    io.to(roomId).emit('load-track', {
      trackUrl,
      playerType,
      currentTime: 0,
    });
  });

  socket.on('player-action', ({ roomId, action, currentTime }) => {
    const room = rooms[roomId];
    if (!room) return;

    const updatedRoom = { ...room };

    if (action === 'play') {
      updatedRoom.isPlaying = true;
      updatedRoom.currentTime = currentTime;
    } else if (action === 'pause') {
      updatedRoom.isPlaying = false;
      updatedRoom.currentTime = currentTime;
    } else if (action === 'seek') {
      updatedRoom.currentTime = currentTime;
    }

    updatedRoom.lastUpdated = Date.now();
    rooms[roomId] = updatedRoom;

    io.to(roomId).emit('sync-state', {
      action,
      currentTime: updatedRoom.currentTime,
    });
  });

  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
