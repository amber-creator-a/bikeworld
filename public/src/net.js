import * as THREE from 'three';
import { createBikeWithIKRider } from './riderIK.js';

function createNameTag(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.roundRect(12, 8, 232, 48, 18);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.scale.set(2.4, 0.6, 1);
  sprite.position.set(0, 2.35, 0);
  return sprite;
}

export class MultiplayerClient {
  constructor(scene) {
    this.scene = scene;
    this.ws = null;
    this.connected = false;
    this.peers = new Map(); // id -> { bike, target, cur }
    this.sendTimer = 0;

    // Build compact UI overlay in top-right corner
    this.ui = document.createElement('div');
    this.ui.style.cssText = `
      position: fixed; top: 10px; right: 12px; z-index: 20;
      background: rgba(0,0,0,0.5); padding: 7px 9px; border-radius: 10px;
      display: flex; flex-direction: column; gap: 5px; font-size: 12px;
      backdrop-filter: blur(4px);
    `;
    this.ui.innerHTML = `
      <div style="display:flex; gap:4px;">
        <input id="mp-name" placeholder="Name" value="Amber" maxlength="12"
          style="width:74px; padding:4px 6px; border-radius:6px; border:none; font-size:12px;">
        <input id="mp-room" placeholder="Room" value="RIDE1" maxlength="10"
          style="width:62px; padding:4px 6px; border-radius:6px; border:none; font-size:12px; text-transform:uppercase;">
        <button id="mp-join"
          style="padding:4px 8px; border-radius:6px; border:none; background:#22c55e; color:#000; font-weight:700; font-size:12px;">
          Join
        </button>
      </div>
      <div id="mp-status" style="color:#e2e8f0; text-align:right;">Offline | Riders: 1</div>
    `;
    document.body.appendChild(this.ui);

    this.nameEl = document.getElementById('mp-name');
    this.roomEl = document.getElementById('mp-room');
    this.joinBtn = document.getElementById('mp-join');
    this.statusEl = document.getElementById('mp-status');

    this.joinBtn.addEventListener('click', () => this.connect());
  }

  connect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    // Automatically connects to the same IP/host serving the game (works on Wi-Fi / Hotspot!)
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    const url = isLocal ? 'ws://localhost:8080' : 'wss://bikeworld-36nm.onrender.com';

    const name = this.nameEl.value.trim() || 'Rider';
    const room = (this.roomEl.value.trim() || 'RIDE1').toUpperCase();

    this.statusEl.textContent = 'Connecting...';
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.joinBtn.textContent = 'Live';
      this.joinBtn.style.background = '#38bdf8';
      ws.send(JSON.stringify({ type: 'join', room, name }));
    };

    ws.onmessage = (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }

      if (msg.type === 'room_count') {
        this.statusEl.textContent = `Room ${room} | Riders: ${msg.count}`;
      }

      if (msg.type === 'peer_state') {
        this.updatePeerTarget(msg);
      }

      if (msg.type === 'peer_leave') {
        this.removePeer(msg.id);
      }
    };

    ws.onclose = () => {
      this.connected = false;
      this.joinBtn.textContent = 'Join';
      this.joinBtn.style.background = '#22c55e';
      this.statusEl.textContent = 'Offline | Riders: 1';
      for (const id of [...this.peers.keys()]) this.removePeer(id);
    };

    ws.onerror = () => {
      this.statusEl.textContent = 'Server not running';
    };
  }

  ensurePeer(id, name, color) {
    if (this.peers.has(id)) return this.peers.get(id);

    const bike = createBikeWithIKRider(color || 0x22c55e, 0x0f172a);
    bike.group.add(createNameTag(name || id));
    this.scene.add(bike.group);

    const entry = {
      bike,
      cur: { x: 0, y: 5, z: 0, yaw: Math.PI, pitch: 0, roll: 0, steer: 0, wheelSpin: 0 },
      target: { x: 0, y: 5, z: 0, yaw: Math.PI, pitch: 0, roll: 0, steer: 0, wheelSpin: 0 },
    };
    this.peers.set(id, entry);
    return entry;
  }

  updatePeerTarget(msg) {
    const p = this.ensurePeer(msg.id, msg.name, msg.color);
    p.target.x = msg.x;
    p.target.y = msg.y;
    p.target.z = msg.z;
    p.target.yaw = msg.yaw;
    p.target.pitch = msg.pitch;
    p.target.roll = msg.roll;
    p.target.steer = msg.steer;
    p.target.wheelSpin = msg.wheelSpin;
  }

  removePeer(id) {
    const p = this.peers.get(id);
    if (!p) return;
    this.scene.remove(p.bike.group);
    this.peers.delete(id);
  }

  update(dt, state) {
    // Send our bike state ~16 times per second
    this.sendTimer += dt;
    if (this.connected && this.ws && this.ws.readyState === 1 && this.sendTimer >= 0.06) {
      this.sendTimer = 0;
      this.ws.send(JSON.stringify({
        type: 'state',
        x: state.x,
        y: state.y,
        z: state.z,
        yaw: state.yaw,
        pitch: state.pitch,
        roll: state.roll,
        steer: state.steer,
        speed: state.speed,
        wheelSpin: state.wheelSpin,
      }));
    }

    // Smoothly interpolate all remote friends every frame
    const k = Math.min(1, dt * 12);
    for (const p of this.peers.values()) {
      const c = p.cur;
      const t = p.target;
      c.x += (t.x - c.x) * k;
      c.y += (t.y - c.y) * k;
      c.z += (t.z - c.z) * k;
      c.yaw += (t.yaw - c.yaw) * k;
      c.pitch += (t.pitch - c.pitch) * k;
      c.roll += (t.roll - c.roll) * k;
      c.steer += (t.steer - c.steer) * k;
      c.wheelSpin = t.wheelSpin;

      p.bike.group.position.set(c.x, c.y, c.z);
      p.bike.group.rotation.order = 'YXZ';
      p.bike.group.rotation.set(c.pitch, c.yaw, c.roll);
      p.bike.updateIK(c.steer, c.roll, c.wheelSpin);
    }
  }
}
