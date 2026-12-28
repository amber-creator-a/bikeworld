import { perlin, smoothstep, getRawTerrainHeight, SEA_LEVEL } from './noise.js';

export const ROAD_HALF_WIDTH = 4.2;
export const ROAD_BLEND_WIDTH = 14.0;

// Smooth infinite spline centerline X as a function of Z
export function getRoadCenterX(z) {
  return (
    Math.sin(z * 0.008) * 42 +
    Math.sin(z * 0.0029 + 1.4) * 58 +
    perlin.noise(z * 0.004, 7.3) * 26
  );
}

// Smooth road elevation sampled along the spline centerline
export function getRoadElevation(z) {
  // Average nearby points along the spline for smooth hills (no sharp bumps)
  const sample = (zz) => {
    const cx = getRoadCenterX(zz);
    return Math.max(SEA_LEVEL + 1.1, getRawTerrainHeight(cx, zz));
  };
  return (
    sample(z - 18) * 0.15 +
    sample(z - 9)  * 0.20 +
    sample(z)      * 0.30 +
    sample(z + 9)  * 0.20 +
    sample(z + 18) * 0.15
  );
}

// Perpendicular distance estimate using local tangent of the spline
export function getRoadInfo(x, z) {
  const cx = getRoadCenterX(z);
  const eps = 2.0;
  const dx = getRoadCenterX(z + eps) - getRoadCenterX(z - eps);
  const tangentLen = Math.hypot(dx, eps * 2);
  // Perpendicular distance to curve
  const dist = Math.abs(x - cx) * (eps * 2 / tangentLen);

  const roadY = getRoadElevation(z);
  const roadMask = 1 - smoothstep(ROAD_HALF_WIDTH - 0.5, ROAD_HALF_WIDTH + 0.6, dist);
  return { dist, roadMask, roadY };
}

// Final single-source-of-truth terrain height (Mountains + Flattened Road)
export function getHeight(x, z) {
  const rawH = getRawTerrainHeight(x, z);
  const { dist, roadY } = getRoadInfo(x, z);

  if (dist >= ROAD_HALF_WIDTH + ROAD_BLEND_WIDTH) return rawH;
  const blend = smoothstep(ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + ROAD_BLEND_WIDTH, dist);
  return roadY * (1 - blend) + rawH * blend;
}

// Surface normal helper (returns {x, y, z})
export function getNormal(x, z) {
  const e = 0.8;
  const hL = getHeight(x - e, z);
  const hR = getHeight(x + e, z);
  const hD = getHeight(x, z - e);
  const hU = getHeight(x, z + e);
  const nx = hL - hR;
  const ny = 2 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}
