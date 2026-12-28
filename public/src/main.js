import * as THREE from 'three';
import { SEA_LEVEL } from './noise.js';
import { getHeight, getNormal, getRoadCenterX } from './road.js';
import {
  createTerrainMaterial,
  createWaterMaterial,
  createSkyMaterial,
  createCloudMaterial,
  createGrassMaterial,
  SUN_DIR,
} from './shaders.js';
import { ChunkManager } from './terrain.js';
import { createBikeWithIKRider } from './riderIK.js';
import { MultiplayerClient } from './net.js';

// Renderer (mobile-optimized pixel ratio cap)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 600);

// Evening lighting matching Atmospheric Scattering sky
const sunLight = new THREE.DirectionalLight(0xffb380, 1.9);
sunLight.position.copy(SUN_DIR).multiplyScalar(120);
scene.add(sunLight);
scene.add(new THREE.HemisphereLight(0x6d7aa8, 0x3b2c20, 0.9));

// Materials
const terrainMat = createTerrainMaterial();
const waterMat = createWaterMaterial();
const skyMat = createSkyMaterial();
const cloudMat = createCloudMaterial();
const grassMat = createGrassMaterial();

// 9. Atmospheric Scattering Sky Dome + 8. Volumetric-style Clouds Dome
const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 16), skyMat);
const clouds = new THREE.Mesh(new THREE.SphereGeometry(380, 24, 16), cloudMat);
scene.add(sky, clouds);

// 5. Infinite Water Lake Plane (tracks player position)
const waterGeo = new THREE.PlaneGeometry(460, 460, 40, 40);
waterGeo.rotateX(-Math.PI / 2);
const water = new THREE.Mesh(waterGeo, waterMat);
water.position.y = SEA_LEVEL;
scene.add(water);

// 10. Chunk Manager
const chunks = new ChunkManager(scene, terrainMat, grassMat);

// 3. Player Bike with 2-Bone IK Rider
const playerBike = createBikeWithIKRider(0xe11d48, 0x1d4ed8);
scene.add(playerBike.group);
const mp = new MultiplayerClient(scene);

// Spawn directly on the spline road
const startZ = 0;
const startX = getRoadCenterX(startZ);
const state = {
  x: startX,
  y: Math.max(SEA_LEVEL + 0.5, getHeight(startX, startZ)),
  z: startZ,
  yaw: Math.PI, // Facing +Z along the road
  pitch: 0,
  roll: 0,
  speed: 0,
  steer: 0,
  wheelSpin: 0,
};

// Build initial chunks instantly so world is ready on frame 1
chunks.update(state.x, state.z, true);

// Touch & Keyboard Input
const input = { left: false, right: false, gas: false, brake: false };

function bindTouchBtn(id, key) {
  const el = document.getElementById(id);
  const on = (e) => { e.preventDefault(); input[key] = true; el.classList.add('active'); };
  const off = (e) => { e.preventDefault(); input[key] = false; el.classList.remove('active'); };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('touchcancel', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}
bindTouchBtn('btn-left', 'left');
bindTouchBtn('btn-right', 'right');
bindTouchBtn('btn-gas', 'gas');
bindTouchBtn('btn-brake', 'brake');

addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = true;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = true;
});
addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = false;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = false;
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// HUD elements
const speedEl = document.getElementById('speed');
const fpsEl = document.getElementById('fps');
const chunkEl = document.getElementById('chunk');

let lastTime = performance.now();
let elapsed = 0;
let fpsFrames = 0;
let fpsTimer = 0;

const camPos = new THREE.Vector3(state.x, state.y + 4, state.z - 8);
const camLook = new THREE.Vector3(state.x, state.y + 1.5, state.z + 5);

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  elapsed += dt;

  // Steering & Acceleration
  const steerTarget = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  state.steer += (steerTarget - state.steer) * Math.min(1, dt * 8);

  if (input.gas) state.speed += 18 * dt;
  else if (input.brake) state.speed -= 22 * dt;
  else state.speed *= Math.pow(0.45, dt);

  state.speed = THREE.MathUtils.clamp(state.speed, -8, 34);

  // Turn rate scales smoothly with speed
  const turnFactor = Math.min(1, Math.abs(state.speed) / 6) * (state.speed >= 0 ? 1 : -1);
  state.yaw += state.steer * 1.85 * turnFactor * dt;

  // Forward movement (bike mesh faces local -Z)
  const fx = -Math.sin(state.yaw);
  const fz = -Math.cos(state.yaw);
  state.x += fx * state.speed * dt;
  state.z += fz * state.speed * dt;

  // Ground height & soft suspension
  const groundY = Math.max(SEA_LEVEL - 0.1, getHeight(state.x, state.z));
  state.y += (groundY - state.y) * Math.min(1, dt * 14);

  // Terrain slope pitch & corner lean roll
  const n = getNormal(state.x, state.z);
  const slopeAlongForward = fx * n.x + fz * n.z;
  const targetPitch = -Math.atan2(slopeAlongForward, n.y);
  state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * 10);

  const targetRoll = state.steer * Math.min(1, Math.abs(state.speed) / 16) * 0.48;
  state.roll += (targetRoll - state.roll) * Math.min(1, dt * 8);

  state.wheelSpin -= (state.speed / 0.38) * dt;

  // Apply transform to bike
  playerBike.group.position.set(state.x, state.y, state.z);
  playerBike.group.rotation.order = 'YXZ';
  playerBike.group.rotation.set(state.pitch, state.yaw, state.roll);

  // Update 2-Bone Inverse Kinematics
  playerBike.updateIK(state.steer, state.roll, state.wheelSpin);

  // Stream infinite chunks around player
  const { cx, cz } = chunks.update(state.x, state.z, false);

  // Move sky, clouds, and water with player
  sky.position.set(state.x, state.y, state.z);
  clouds.position.set(state.x, state.y, state.z);
  water.position.x = Math.round(state.x / 20) * 20;
  water.position.z = Math.round(state.z / 20) * 20;

  // Animate shaders
  waterMat.uniforms.uTime.value = elapsed;
  cloudMat.uniforms.uTime.value = elapsed;
  grassMat.uniforms.uTime.value = elapsed;

  // Smooth chase camera + speed FOV kick
  const desiredCamX = state.x - fx * 7.2;
  const desiredCamZ = state.z - fz * 7.2;
  const desiredCamY = Math.max(getHeight(desiredCamX, desiredCamZ) + 1.4, state.y + 3.2);
  camPos.lerp(new THREE.Vector3(desiredCamX, desiredCamY, desiredCamZ), Math.min(1, dt * 7));
  camLook.lerp(new THREE.Vector3(state.x + fx * 6, state.y + 1.4, state.z + fz * 6), Math.min(1, dt * 10));
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  const targetFov = 62 + Math.min(12, Math.abs(state.speed) * 0.35);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5);
  camera.updateProjectionMatrix();

  mp.update(dt, state);
  renderer.render(scene, camera);

  // HUD update
  fpsFrames++;
  fpsTimer += dt;
  if (fpsTimer >= 0.4) {
    fpsEl.textContent = Math.round(fpsFrames / fpsTimer);
    fpsFrames = 0;
    fpsTimer = 0;
  }
  speedEl.textContent = Math.round(Math.abs(state.speed) * 3.6);
  chunkEl.textContent = `${cx},${cz}`;
}

requestAnimationFrame(animate);
