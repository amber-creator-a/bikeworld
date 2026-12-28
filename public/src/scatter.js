import * as THREE from 'three';
import { SEA_LEVEL } from './noise.js';
import { getHeight, getNormal, getRoadInfo, ROAD_HALF_WIDTH } from './road.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast 2D Bridson's Poisson-disc sampling inside [0..size, 0..size]
function poissonDisc(size, radius, rand, maxSamples = 90) {
  const cellSize = radius / Math.SQRT2;
  const gridSize = Math.ceil(size / cellSize);
  const grid = new Int32Array(gridSize * gridSize).fill(-1);
  const points = [];
  const active = [];

  const first = [rand() * size, rand() * size];
  points.push(first);
  active.push(0);
  grid[Math.floor(first[1] / cellSize) * gridSize + Math.floor(first[0] / cellSize)] = 0;

  while (active.length > 0 && points.length < maxSamples) {
    const aIdx = Math.floor(rand() * active.length);
    const pt = points[active[aIdx]];
    let found = false;

    for (let k = 0; k < 12; k++) {
      const angle = rand() * Math.PI * 2;
      const dist = radius * (1 + rand());
      const nx = pt[0] + Math.cos(angle) * dist;
      const ny = pt[1] + Math.sin(angle) * dist;
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;

      const gx = Math.floor(nx / cellSize);
      const gy = Math.floor(ny / cellSize);
      let ok = true;

      for (let yy = Math.max(0, gy - 2); yy <= Math.min(gridSize - 1, gy + 2) && ok; yy++) {
        for (let xx = Math.max(0, gx - 2); xx <= Math.min(gridSize - 1, gx + 2) && ok; xx++) {
          const idx = grid[yy * gridSize + xx];
          if (idx !== -1) {
            const dx = nx - points[idx][0];
            const dy = ny - points[idx][1];
            if (dx * dx + dy * dy < radius * radius) ok = false;
          }
        }
      }

      if (ok) {
        const newIdx = points.length;
        points.push([nx, ny]);
        active.push(newIdx);
        grid[gy * gridSize + gx] = newIdx;
        found = true;
        break;
      }
    }
    if (!found) active.splice(aIdx, 1);
  }
  return points;
}

// Shared low-poly geometries & materials (reused by all chunks for high mobile FPS)
const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.2, 5);
trunkGeo.translate(0, 1.1, 0);
const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4b3621 });

const crownGeo = new THREE.ConeGeometry(1.7, 4.4, 6);
crownGeo.translate(0, 3.8, 0);
const crownMat = new THREE.MeshLambertMaterial({ color: 0x214e24 });

const rockGeo = new THREE.DodecahedronGeometry(0.95, 0);
const rockMat = new THREE.MeshLambertMaterial({ color: 0x6b6560 });

const grassGeo = new THREE.ConeGeometry(0.14, 0.9, 3);
grassGeo.translate(0, 0.45, 0);

const dummy = new THREE.Object3D();

export function populateChunkProps(cx, cz, chunkSize, grassMat) {
  const seed = ((cx * 73856093) ^ (cz * 19349663) ^ 99123) >>> 0;
  const rand = mulberry32(seed);
  const group = new THREE.Group();

  const x0 = cx * chunkSize;
  const z0 = cz * chunkSize;

  // 1) Trees via Poisson-disc
  const treePts = poissonDisc(chunkSize, 10.5, rand, 45);
  const validTrees = [];
  for (const [lx, lz] of treePts) {
    const wx = x0 + lx;
    const wz = z0 + lz;
    const { dist } = getRoadInfo(wx, wz);
    if (dist < ROAD_HALF_WIDTH + 3.0) continue;
    const h = getHeight(wx, wz);
    if (h < SEA_LEVEL + 0.8 || h > 24) continue;
    const n = getNormal(wx, wz);
    if (n.y < 0.78) continue;
    validTrees.push({ wx, h, wz, s: 0.75 + rand() * 0.7, rot: rand() * Math.PI * 2 });
  }

  if (validTrees.length > 0) {
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, validTrees.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, validTrees.length);
    validTrees.forEach((t, i) => {
      dummy.position.set(t.wx, t.h - 0.15, t.wz);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
    });
    group.add(trunks, crowns);
  }

  // 2) Rocks via Poisson-disc
  const rockPts = poissonDisc(chunkSize, 18, rand, 18);
  const validRocks = [];
  for (const [lx, lz] of rockPts) {
    const wx = x0 + lx;
    const wz = z0 + lz;
    const { dist } = getRoadInfo(wx, wz);
    if (dist < ROAD_HALF_WIDTH + 2.5) continue;
    const h = getHeight(wx, wz);
    if (h < SEA_LEVEL + 0.2) continue;
    validRocks.push({ wx, h, wz, sx: 0.7 + rand() * 1.1, sy: 0.45 + rand() * 0.65, sz: 0.7 + rand() * 1.1 });
  }

  if (validRocks.length > 0) {
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, validRocks.length);
    validRocks.forEach((r, i) => {
      dummy.position.set(r.wx, r.h - 0.1, r.wz);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    });
    group.add(rocks);
  }

  // 3) Wind grass clumps
  const grassPts = poissonDisc(chunkSize, 3.8, rand, 220);
  const validGrass = [];
  for (const [lx, lz] of grassPts) {
    const wx = x0 + lx;
    const wz = z0 + lz;
    const { dist } = getRoadInfo(wx, wz);
    if (dist < ROAD_HALF_WIDTH + 1.2) continue;
    const h = getHeight(wx, wz);
    if (h < SEA_LEVEL + 0.6 || h > 20) continue;
    const n = getNormal(wx, wz);
    if (n.y < 0.80) continue;
    validGrass.push({ wx, h, wz, s: 0.8 + rand() * 0.9, rot: rand() * Math.PI * 2 });
  }

  if (validGrass.length > 0) {
    const grass = new THREE.InstancedMesh(grassGeo, grassMat, validGrass.length);
    validGrass.forEach((g, i) => {
      dummy.position.set(g.wx, g.h - 0.05, g.wz);
      dummy.rotation.set(0, g.rot, 0);
      dummy.scale.set(1.2 * g.s, g.s, 1.2 * g.s);
      dummy.updateMatrix();
      grass.setMatrixAt(i, dummy.matrix);
    });
    group.add(grass);
  }

  return group;
}
