import * as THREE from 'three';
import { getHeight, getRoadInfo } from './road.js';
import { populateChunkProps } from './scatter.js';

export const CHUNK_SIZE = 72;
const CHUNK_SEGS = 28;
const VIEW_RADIUS = 2; // 5x5 active chunks around the bike

export class ChunkManager {
  constructor(scene, terrainMat, grassMat) {
    this.scene = scene;
    this.terrainMat = terrainMat;
    this.grassMat = grassMat;
    this.chunks = new Map();
    this.lastCX = null;
    this.lastCZ = null;
    this.queue = [];
  }

  key(cx, cz) {
    return `${cx},${cz}`;
  }

  buildChunk(cx, cz) {
    const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SEGS, CHUNK_SEGS);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const count = pos.count;
    const roadMaskArr = new Float32Array(count);
    const roadDistArr = new Float32Array(count);

    const x0 = cx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
    const z0 = cz * CHUNK_SIZE + CHUNK_SIZE * 0.5;

    for (let i = 0; i < count; i++) {
      const wx = x0 + pos.getX(i);
      const wz = z0 + pos.getZ(i);
      const h = getHeight(wx, wz);
      const { dist, roadMask } = getRoadInfo(wx, wz);

      pos.setY(i, h);
      roadMaskArr[i] = roadMask;
      roadDistArr[i] = dist;
    }

    geo.setAttribute('aRoadMask', new THREE.BufferAttribute(roadMaskArr, 1));
    geo.setAttribute('aRoadDist', new THREE.BufferAttribute(roadDistArr, 1));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, this.terrainMat);
    mesh.position.set(x0, 0, z0);

    const props = populateChunkProps(cx, cz, CHUNK_SIZE, this.grassMat);
    const group = new THREE.Group();
    group.add(mesh, props);
    this.scene.add(group);

    this.chunks.set(this.key(cx, cz), { group, mesh, geo });
  }

  removeChunk(k) {
    const entry = this.chunks.get(k);
    if (!entry) return;
    this.scene.remove(entry.group);
    entry.geo.dispose();
    this.chunks.delete(k);
  }

  update(playerX, playerZ, buildAllNow = false) {
    const cx = Math.floor(playerX / CHUNK_SIZE);
    const cz = Math.floor(playerZ / CHUNK_SIZE);

    if (cx !== this.lastCX || cz !== this.lastCZ) {
      this.lastCX = cx;
      this.lastCZ = cz;

      const wanted = new Set();
      this.queue = [];

      for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
        for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
          const ncx = cx + dx;
          const ncz = cz + dz;
          const k = this.key(ncx, ncz);
          wanted.add(k);
          if (!this.chunks.has(k)) {
            this.queue.push({ cx: ncx, cz: ncz, d2: dx * dx + dz * dz });
          }
        }
      }

      // Build closest chunks first
      this.queue.sort((a, b) => a.d2 - b.d2);

      // Remove out-of-range chunks
      for (const k of [...this.chunks.keys()]) {
        if (!wanted.has(k)) this.removeChunk(k);
      }
    }

    if (buildAllNow) {
      while (this.queue.length > 0) {
        const next = this.queue.shift();
        if (!this.chunks.has(this.key(next.cx, next.cz))) {
          this.buildChunk(next.cx, next.cz);
        }
      }
    } else if (this.queue.length > 0) {
      const next = this.queue.shift();
      if (!this.chunks.has(this.key(next.cx, next.cz))) {
        this.buildChunk(next.cx, next.cz);
      }
    }

    return { cx, cz };
  }
}
