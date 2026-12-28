import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

// Position a cylinder limb segment cleanly between two 3D points
function placeLimb(mesh, p1, p2) {
  _mid.addVectors(p1, p2).multiplyScalar(0.5);
  mesh.position.copy(_mid);
  _dir.subVectors(p2, p1);
  const len = _dir.length() || 0.001;
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(_up, _dir.normalize());
}

// 2-bone analytic IK solver (law of cosines)
function solveTwoBoneIK(rootPos, targetPos, poleHint, L1, L2, upperMesh, lowerMesh) {
  _a.subVectors(targetPos, rootPos);
  const rawDist = _a.length();
  const minDist = Math.abs(L1 - L2) + 0.01;
  const maxDist = (L1 + L2) - 0.01;
  const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

  _dir.copy(_a).normalize();
  // Orthogonal bend direction from poleHint
  const proj = poleHint.dot(_dir);
  _bend.copy(poleHint).addScaledVector(_dir, -proj);
  if (_bend.lengthSq() < 0.0001) _bend.set(0, -1, 0);
  _bend.normalize();

  // Law of cosines for elbow/knee position
  const cosAngle = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const along = L1 * cosAngle;
  const perp = Math.sqrt(Math.max(0, L1 * L1 - along * along));

  _b.copy(rootPos).addScaledVector(_dir, along).addScaledVector(_bend, perp);
  _c.copy(rootPos).addScaledVector(_dir, d);

  placeLimb(upperMesh, rootPos, _b);
  placeLimb(lowerMesh, _b, _c);
}

export function createBikeWithIKRider(bodyColor = 0xe11d48, jacketColor = 0x1d4ed8) {
  const group = new THREE.Group();

  // Materials
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.3, metalness: 0.4 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.8 });

  // Wheels (local forward = -Z)
  const wheelGeo = new THREE.TorusGeometry(0.38, 0.11, 8, 18);
  wheelGeo.rotateY(Math.PI / 2);

  const rearWheel = new THREE.Mesh(wheelGeo, tireMat);
  rearWheel.position.set(0, 0.48, 0.82);
  group.add(rearWheel);

  const frontWheel = new THREE.Mesh(wheelGeo, tireMat);
  frontWheel.position.set(0, 0.48, -0.82);

  // Bike frame & tank
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 1.35), darkMat);
  frame.position.set(0, 0.76, 0.02);
  group.add(frame);

  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.30, 0.72), bodyMat);
  tank.position.set(0, 1.05, -0.18);
  tank.rotation.x = 0.18;
  group.add(tank);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.68), darkMat);
  seat.position.set(0, 0.98, 0.42);
  group.add(seat);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.48), bodyMat);
  tail.position.set(0, 1.08, 0.82);
  tail.rotation.x = 0.25;
  group.add(tail);

  // Steering fork + handlebars
  const fork = new THREE.Group();
  fork.position.set(0, 0.95, -0.58);
  group.add(fork);

  const frontWheelPivot = new THREE.Group();
  frontWheelPivot.position.set(0, -0.47, -0.24);
  frontWheelPivot.add(frontWheel);
  fork.add(frontWheelPivot);
  frontWheel.position.set(0, 0, 0);

  const forkTube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.72, 6), darkMat);
  forkTube.position.set(0, -0.14, -0.1);
  forkTube.rotation.x = 0.36;
  fork.add(forkTube);

  const headlight = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0 })
  );
  headlight.position.set(0, 0.16, -0.24);
  fork.add(headlight);

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.82, 6), darkMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 0.34, 0.04);
  fork.add(handlebar);

  // Exact IK grip target nodes on the handlebar
  const gripL = new THREE.Object3D();
  gripL.position.set(-0.37, 0.34, 0.08);
  const gripR = new THREE.Object3D();
  gripR.position.set(0.37, 0.34, 0.08);
  fork.add(gripL, gripR);

  // Exact IK footpeg targets on the bike frame
  const pegL = new THREE.Object3D();
  pegL.position.set(-0.28, 0.56, 0.18);
  const pegR = new THREE.Object3D();
  pegR.position.set(0.28, 0.56, 0.18);
  group.add(pegL, pegR);

  // Rider torso + helmet
  const rider = new THREE.Group();
  rider.position.set(0, 1.05, 0.34);
  group.add(rider);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.26), jacketMat);
  torso.position.set(0, 0.36, -0.08);
  torso.rotation.x = 0.38; // Sporty forward lean
  rider.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), bodyMat);
  head.position.set(0, 0.78, -0.22);
  rider.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.12), visorMat);
  visor.position.set(0, 0.78, -0.35);
  rider.add(visor);

  // Shoulder & hip anchors attached to rider torso
  const shoulderL = new THREE.Object3D();
  shoulderL.position.set(-0.24, 0.58, -0.17);
  const shoulderR = new THREE.Object3D();
  shoulderR.position.set(0.24, 0.58, -0.17);
  const hipL = new THREE.Object3D();
  hipL.position.set(-0.15, 0.08, 0.02);
  const hipR = new THREE.Object3D();
  hipR.position.set(0.15, 0.08, 0.02);
  rider.add(shoulderL, shoulderR, hipL, hipR);

  // Limb cylinders (unit height, scaled dynamically by IK)
  const armGeo = new THREE.CylinderGeometry(0.06, 0.052, 1, 6);
  const legGeo = new THREE.CylinderGeometry(0.075, 0.06, 1, 6);

  const upperArmL = new THREE.Mesh(armGeo, jacketMat);
  const lowerArmL = new THREE.Mesh(armGeo, jacketMat);
  const upperArmR = new THREE.Mesh(armGeo, jacketMat);
  const lowerArmR = new THREE.Mesh(armGeo, jacketMat);

  const upperLegL = new THREE.Mesh(legGeo, pantsMat);
  const lowerLegL = new THREE.Mesh(legGeo, pantsMat);
  const upperLegR = new THREE.Mesh(legGeo, pantsMat);
  const lowerLegR = new THREE.Mesh(legGeo, pantsMat);

  group.add(upperArmL, lowerArmL, upperArmR, lowerArmR, upperLegL, lowerLegL, upperLegR, lowerLegR);

  const pShoulderL = new THREE.Vector3(), pShoulderR = new THREE.Vector3();
  const pGripL = new THREE.Vector3(), pGripR = new THREE.Vector3();
  const pHipL = new THREE.Vector3(), pHipR = new THREE.Vector3();
  const pPegL = new THREE.Vector3(), pPegR = new THREE.Vector3();
  const poleArmL = new THREE.Vector3(), poleArmR = new THREE.Vector3();
  const poleLegL = new THREE.Vector3(), poleLegR = new THREE.Vector3();

  function updateIK(steer = 0, lean = 0, wheelSpin = 0) {
    fork.rotation.y = steer * 0.55;
    rearWheel.rotation.x = wheelSpin;
    frontWheel.rotation.x = wheelSpin;

    // Subtle rider counter-lean toward turn
    rider.rotation.z = -lean * 0.25;
    rider.position.x = -lean * 0.08;

    group.updateMatrixWorld(true);

    const invGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const toLocal = (obj, out) => out.setFromMatrixPosition(obj.matrixWorld).applyMatrix4(invGroup);

    toLocal(shoulderL, pShoulderL);
    toLocal(shoulderR, pShoulderR);
    toLocal(gripL, pGripL);
    toLocal(gripR, pGripR);

    toLocal(hipL, pHipL);
    toLocal(hipR, pHipR);
    toLocal(pegL, pPegL);
    toLocal(pegR, pPegR);

    // Elbows bend outward & slightly down; knees bend forward & outward
    poleArmL.set(-0.7, -0.5, 0.35);
    poleArmR.set(0.7, -0.5, 0.35);
    poleLegL.set(-0.35, 0.35, -0.9);
    poleLegR.set(0.35, 0.35, -0.9);

    solveTwoBoneIK(pShoulderL, pGripL, poleArmL, 0.34, 0.34, upperArmL, lowerArmL);
    solveTwoBoneIK(pShoulderR, pGripR, poleArmR, 0.34, 0.34, upperArmR, lowerArmR);
    solveTwoBoneIK(pHipL, pPegL, poleLegL, 0.42, 0.42, upperLegL, lowerLegL);
    solveTwoBoneIK(pHipR, pPegR, poleLegR, 0.42, 0.42, upperLegR, lowerLegR);
  }

  return { group, updateIK };
}
