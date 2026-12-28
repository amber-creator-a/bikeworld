const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const wss = new WebSocketServer({ port: PORT });

// rooms: Map<roomCode, Map<playerId, ws>>
const rooms = new Map();
let nextId = 1;
const COLORS = [0x22c55e, 0xf59e0b, 0xa855f7, 0x06b6d4, 0xf97316, 0xec4899];

function broadcast(roomCode, senderId, data) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const msg = JSON.stringify(data);
  for (const [id, client] of room) {
    if (id !== senderId && client.readyState === 1) {
      client.send(msg);
    }
  }
}

wss.on('connection', (ws) => {
  const id = `p${nextId++}`;
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];
  let currentRoom = null;
  let playerName = `Rider-${id}`;

  ws.send(JSON.stringify({ type: 'welcome', id, color }));

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    if (msg.type === 'join') {
      const code = String(msg.room || 'RIDE1').toUpperCase().slice(0, 12);
      currentRoom = code;
      playerName = String(msg.name || playerName).slice(0, 16);

      if (!rooms.has(code)) rooms.set(code, new Map());
      const room = rooms.get(code);
      room.set(id, ws);

      console.log(`[${code}] ${playerName} (${id}) joined — online: ${room.size}`);

      // Notify others
      broadcast(code, id, { type: 'peer_join', id, name: playerName, color });
      // Send updated player count to everyone in room
      const countMsg = JSON.stringify({ type: 'room_count', count: room.size });
      for (const client of room.values()) {
        if (client.readyState === 1) client.send(countMsg);
      }
    }

    if (msg.type === 'state' && currentRoom) {
      broadcast(currentRoom, id, {
        type: 'peer_state',
        id,
        name: playerName,
        color,
        x: msg.x,
        y: msg.y,
        z: msg.z,
        yaw: msg.yaw,
        pitch: msg.pitch,
        roll: msg.roll,
        steer: msg.steer,
        speed: msg.speed,
        wheelSpin: msg.wheelSpin,
      });
    }
  });

  ws.on('close', () => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    room.delete(id);
    console.log(`[${currentRoom}] ${playerName} left — online: ${room.size}`);

    broadcast(currentRoom, id, { type: 'peer_leave', id });
    const countMsg = JSON.stringify({ type: 'room_count', count: room.size });
    for (const client of room.values()) {
      if (client.readyState === 1) client.send(countMsg);
    }
    if (room.size === 0) rooms.delete(currentRoom);
  });
});

console.log(`BikeWorld Multiplayer Server running on ws://0.0.0.0:${PORT}`);
