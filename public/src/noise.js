export const SEA_LEVEL = 2.0;

// Seeded 2D Perlin Noise
class Perlin2D {
  constructor(seed = 42) {
    this.perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;

    let s = seed >>> 0;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  lerp(a, b, t) {
    return a + t * (b - a);
  }

  grad(hash, x, y) {
    switch (hash & 7) {
      case 0: return x + y;
      case 1: return -x + y;
      case 2: return x - y;
      case 3: return -x - y;
      case 4: return x;
      case 5: return -x;
      case 6: return y;
      default: return -y;
    }
  }

  noise(x, y) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    x -= Math.floor(x);
    y -= Math.floor(y);

    const u = this.fade(x);
    const v = this.fade(y);

    const A = this.perm[X] + Y;
    const B = this.perm[X + 1] + Y;

    return this.lerp(
      this.lerp(this.grad(this.perm[A], x, y), this.grad(this.perm[B], x - 1, y), u),
      this.lerp(this.grad(this.perm[A + 1], x, y - 1), this.grad(this.perm[B + 1], x - 1, y - 1), u),
      v
    );
  }

  fbm(x, y, octaves = 4) {
    let value = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      value += amp * this.noise(x * freq, y * freq);
      norm += amp;
      freq *= 2.02;
      amp *= 0.5;
    }
    return value / norm;
  }
}

export const perlin = new Perlin2D(1337);

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Raw mountain + valley height (before road flattening)
export function getRawTerrainHeight(x, z) {
  // Low frequency mountain vs lake basin mask
  const basin = perlin.fbm(x * 0.0028 + 10, z * 0.0028 - 5, 2);
  const baseHills = perlin.fbm(x * 0.008, z * 0.008, 4);
  const ridge = 1 - Math.abs(perlin.noise(x * 0.0045 + 31, z * 0.0045 + 17));

  let h = baseHills * 22 + ridge * ridge * 26 * smoothstep(-0.1, 0.45, basin);

  // Carve smooth lake valleys
  if (basin < -0.18) {
    h -= smoothstep(-0.18, -0.45, basin) * 14;
  }

  return h + 3.0;
}
