import * as THREE from 'three';

const SHARED_FOG_COLOR = new THREE.Color(0xd97b54); // Evening horizon fog

export const FOG_COLOR = SHARED_FOG_COLOR;
export const SUN_DIR = new THREE.Vector3(-0.45, 0.28, -0.85).normalize();

// 4. SPLAT MAPPING TERRAIN SHADER (Grass, Rock, Snow, Road)
export function createTerrainMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: SUN_DIR.clone() },
      uFogColor: { value: SHARED_FOG_COLOR.clone() },
      uFogNear: { value: 65.0 },
      uFogFar: { value: 210.0 },
    },
    vertexShader: /* glsl */`
      attribute float aRoadMask;
      attribute float aRoadDist;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vRoadMask;
      varying float vRoadDist;
      varying float vDist;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vRoadMask = aRoadMask;
        vRoadDist = aRoadDist;
        vec4 mv = viewMatrix * wp;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vRoadMask;
      varying float vRoadDist;
      varying float vDist;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 n = normalize(vNormalW);
        float h = vWorldPos.y;
        float slope = 1.0 - clamp(n.y, 0.0, 1.0);

        // Micro detail variation
        float grit = hash21(floor(vWorldPos.xz * 1.5)) * 0.06;

        // Splat colors: sand/shore, grass, rock, snow
        vec3 shoreCol = vec3(0.58, 0.50, 0.36);
        vec3 grassCol = vec3(0.20, 0.42, 0.17) + grit;
        vec3 rockCol  = vec3(0.36, 0.33, 0.31) + grit;
        vec3 snowCol  = vec3(0.90, 0.92, 0.95);

        // Blend by height & slope
        vec3 col = mix(shoreCol, grassCol, smoothstep(2.2, 4.2, h));
        float rockMask = smoothstep(0.18, 0.42, slope);
        col = mix(col, rockCol, rockMask);
        float snowMask = smoothstep(21.0, 29.0, h - slope * 10.0);
        col = mix(col, snowCol, snowMask);

        // Spline road asphalt + center dashed line
        vec3 asphalt = vec3(0.14, 0.14, 0.16) + grit * 0.5;
        float dash = step(0.45, fract(vWorldPos.z * 0.12));
        float centerLine = (1.0 - smoothstep(0.08, 0.18, vRoadDist)) * dash;
        asphalt = mix(asphalt, vec3(0.92, 0.78, 0.25), centerLine);
        col = mix(col, asphalt, clamp(vRoadMask, 0.0, 1.0));

        // Sunset lighting
        float diff = max(dot(n, normalize(uSunDir)), 0.0);
        vec3 sunCol = vec3(1.15, 0.76, 0.48);
        vec3 skyAmb = vec3(0.34, 0.36, 0.52);
        vec3 lit = col * (skyAmb + sunCol * diff * 0.95);

        // Aerial sunset fog hides chunk edges
        float fogF = smoothstep(uFogNear, uFogFar, vDist);
        lit = mix(lit, uFogColor, fogF);

        gl_FragColor = vec4(lit, 1.0);
      }
    `,
  });
}

// 5. WATER SHADER (Animated lake ripples + Fresnel sunset reflection)
export function createWaterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
      uFogColor: { value: SHARED_FOG_COLOR.clone() },
    },
    vertexShader: /* glsl */`
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vDist;
      void main() {
        vec3 p = position;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        wp.y += sin(wp.x * 0.35 + uTime * 1.4) * 0.07 + cos(wp.z * 0.28 + uTime * 1.1) * 0.06;
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        vec2 uv = vWorldPos.xz * 0.18;
        float w1 = sin(uv.x * 3.1 + uTime * 1.6) * cos(uv.y * 2.4 - uTime * 1.1);
        float w2 = sin(uv.x * 5.7 - uTime * 1.2 + uv.y * 4.3);
        vec3 n = normalize(vec3((w1 + w2) * 0.09, 1.0, (w1 - w2) * 0.09));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(n, V), 0.0), 3.0);

        vec3 deepCol = vec3(0.04, 0.18, 0.28);
        vec3 skyRefl = vec3(0.88, 0.52, 0.36);
        vec3 col = mix(deepCol, skyRefl, fresnel * 0.85);

        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(n, H), 0.0), 96.0);
        col += vec3(1.0, 0.78, 0.45) * spec * 1.6;

        float fogF = smoothstep(65.0, 210.0, vDist);
        col = mix(col, uFogColor, fogF);

        gl_FragColor = vec4(col, 0.84);
      }
    `,
  });
}

// 9. ATMOSPHERIC SCATTERING SKY DOME (Evening sunset Rayleigh + Mie)
export function createSkyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 s = normalize(uSunDir);
        float elev = clamp(d.y, -0.2, 1.0);

        vec3 zenith  = vec3(0.11, 0.17, 0.38);
        vec3 midSky  = vec3(0.55, 0.33, 0.48);
        vec3 horizon = vec3(0.95, 0.52, 0.30);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, max(elev, 0.0)));
        col = mix(col, zenith, smoothstep(0.18, 0.75, max(elev, 0.0)));

        // Mie forward scattering & sun disc
        float mu = max(dot(d, s), 0.0);
        col += vec3(1.0, 0.55, 0.22) * pow(mu, 6.0) * 0.55;
        col += vec3(1.0, 0.85, 0.55) * pow(mu, 180.0) * 1.8;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// 8. VOLUMETRIC-STYLE CLOUD DOME (Lightweight scrolling fBm + warm rim lighting)
export function createCloudMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1,0)), f.x),
          mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        if (d.y < 0.04) discard;

        vec2 uv = d.xz / (d.y + 0.18) * 1.45;
        uv += vec2(uTime * 0.015, uTime * 0.006);

        float n = fbm(uv);
        float alpha = smoothstep(0.46, 0.78, n) * smoothstep(0.04, 0.22, d.y);
        if (alpha < 0.01) discard;

        float sunFacing = pow(max(dot(d, normalize(uSunDir)), 0.0), 2.5);
        vec3 shadowCol = vec3(0.32, 0.24, 0.38);
        vec3 litCol    = vec3(1.00, 0.74, 0.52);
        vec3 col = mix(shadowCol, litCol, 0.35 + sunFacing * 0.65);

        gl_FragColor = vec4(col, alpha * 0.78);
      }
    `,
  });
}

// 7. WIND SHADER FOR INSTANCED GRASS
export function createGrassMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: SHARED_FOG_COLOR.clone() },
    },
    vertexShader: /* glsl */`
      uniform float uTime;
      varying float vTip;
      varying float vDist;
      void main() {
        vec3 pos = position;
        vec4 worldBase = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uTime * 2.1 + worldBase.x * 0.18 + worldBase.z * 0.13) * 0.28;
        float swayZ = cos(uTime * 1.6 + worldBase.z * 0.17) * 0.14;
        float tip = clamp(pos.y, 0.0, 1.0);
        pos.x += sway * tip * tip;
        pos.z += swayZ * tip * tip;

        vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
        vec4 mv = viewMatrix * wp;
        vTip = tip;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uFogColor;
      varying float vTip;
      varying float vDist;
      void main() {
        vec3 root = vec3(0.14, 0.28, 0.10);
        vec3 tip  = vec3(0.56, 0.64, 0.24);
        vec3 col = mix(root, tip, vTip);
        float fogF = smoothstep(45.0, 130.0, vDist);
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
