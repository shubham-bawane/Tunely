# Listen Together

A minimal web app for synchronizing music playback across multiple users using Node.js, Express, Socket.IO, and vanilla HTML/CSS/JS.

## Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. Open the app in your browser at [http://localhost:3000](http://localhost:3000).

## Features
- Create or join a shared room.
- Paste a direct audio URL or YouTube link to load a track.
- Play, pause, and seek actions sync in real time between users.
- Unsupported links show a helpful message.
