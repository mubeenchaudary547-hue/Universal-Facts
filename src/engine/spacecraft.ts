import * as THREE from 'three';

/**
 * Composite multi-part PBR procedural spacecraft models (6–12 distinct parts each)
 * with calibrated metalness/roughness contrast.
 */

export function createISSModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'iss-model';

  const metalLight = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.72, roughness: 0.28 });
  const trussDark = new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.85, roughness: 0.42 });
  const solarMat = new THREE.MeshStandardMaterial({ color: 0x9b5a1e, metalness: 0.65, roughness: 0.24, side: THREE.DoubleSide });
  const radiatorMat = new THREE.MeshStandardMaterial({ color: 0xe8edf2, metalness: 0.25, roughness: 0.68, side: THREE.DoubleSide });

  // Main Integrated Truss
  const truss = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.055, 0.055), trussDark);
  group.add(truss);

  // Pressurized core hab modules along Z
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.68, 12), metalLight);
  core.rotation.x = Math.PI / 2;
  group.add(core);

  // Cross lab modules (Columbus & Kibo)
  const labs = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.34, 12), metalLight);
  labs.rotation.z = Math.PI / 2;
  labs.position.z = 0.14;
  group.add(labs);

  // 4 pairs of copper-gold solar array wings
  const offsets = [-0.66, -0.5, 0.5, 0.66];
  offsets.forEach((ox) => {
    const panelN = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.01, 0.46), solarMat);
    panelN.position.set(ox, 0, 0.26);
    group.add(panelN);
    const panelS = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.01, 0.46), solarMat);
    panelS.position.set(ox, 0, -0.26);
    group.add(panelS);
  });

  // Thermal radiators
  [-0.22, 0.22].forEach((rx) => {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.01), radiatorMat);
    rad.position.set(rx, -0.14, -0.08);
    group.add(rad);
  });

  group.scale.setScalar(0.18);
  return group;
}

export function createJWSTModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'jwst-model';

  const goldMirror = new THREE.MeshStandardMaterial({ color: 0xe5a93c, metalness: 0.96, roughness: 0.14 });
  const shieldMat = new THREE.MeshStandardMaterial({ color: 0xc2c9d4, metalness: 0.8, roughness: 0.32, side: THREE.DoubleSide });
  const busMat = new THREE.MeshStandardMaterial({ color: 0x383f4a, metalness: 0.55, roughness: 0.55 });

  // Diamond 5-layer kite sunshield
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.52);
  shape.lineTo(0.28, 0);
  shape.lineTo(0, -0.52);
  shape.lineTo(-0.28, 0);
  shape.closePath();
  const shieldGeo = new THREE.ShapeGeometry(shape);

  for (let i = 0; i < 3; i++) {
    const layer = new THREE.Mesh(shieldGeo, shieldMat);
    layer.rotation.x = -Math.PI / 2;
    layer.position.y = -0.03 * i;
    layer.scale.setScalar(1 - i * 0.03);
    group.add(layer);
  }

  // Hexagonal gold-coated primary mirror
  const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.025, 6), goldMirror);
  mirror.rotation.z = Math.PI / 2;
  mirror.position.set(-0.04, 0.22, 0);
  group.add(mirror);

  // Secondary mirror boom + disk
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 6), busMat);
  boom.rotation.z = Math.PI / 2;
  boom.position.set(0.09, 0.22, 0);
  group.add(boom);

  const secondary = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.018, 12), busMat);
  secondary.rotation.z = Math.PI / 2;
  secondary.position.set(0.22, 0.22, 0);
  group.add(secondary);

  // Spacecraft bus below sunshield
  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.16), busMat);
  bus.position.set(0, -0.14, 0);
  group.add(bus);

  group.scale.setScalar(0.22);
  return group;
}

export function createMarsOrbiterModel(): THREE.Group {
  const group = new THREE.Group();
  const busMat = new THREE.MeshStandardMaterial({ color: 0xd4a442, metalness: 0.88, roughness: 0.26 });
  const dishMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.35, roughness: 0.62, side: THREE.DoubleSide });
  const solarMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, metalness: 0.55, roughness: 0.28, side: THREE.DoubleSide });

  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 8), busMat);
  group.add(bus);

  // Parabolic high-gain dish via LatheGeometry
  const pts = [
    new THREE.Vector2(0.005, 0),
    new THREE.Vector2(0.06, 0.015),
    new THREE.Vector2(0.12, 0.055),
  ];
  const dish = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), dishMat);
  dish.position.y = 0.09;
  group.add(dish);

  // Dual solar wings
  [-0.26, 0.26].forEach((x) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.015, 0.015), dishMat);
    arm.position.set(x * 0.55, 0, 0);
    group.add(arm);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.01, 0.13), solarMat);
    wing.position.set(x, 0, 0);
    group.add(wing);
  });

  // HiRISE camera barrel
  const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.11, 10), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 }));
  cam.position.set(0, -0.1, 0.04);
  group.add(cam);

  group.scale.setScalar(0.2);
  return group;
}

export function createVoyagerModel(): THREE.Group {
  const group = new THREE.Group();
  const dishMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide });
  const busMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.32 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe5a93c, metalness: 0.95, roughness: 0.18 });

  const pts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.09, 0.02),
    new THREE.Vector2(0.18, 0.065),
  ];
  const dish = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), dishMat);
  group.add(dish);

  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 10), busMat);
  bus.position.y = -0.04;
  group.add(bus);

  // Golden Record plaque accent
  const record = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.008, 16), goldMat);
  record.rotation.z = Math.PI / 2;
  record.position.set(0.092, -0.04, 0);
  group.add(record);

  // Long magnetometer boom
  const magBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.75, 6), busMat);
  magBoom.rotation.z = Math.PI / 2;
  magBoom.position.set(-0.42, -0.04, 0);
  group.add(magBoom);

  // RTG power boom
  const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.24, 8), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.5 }));
  rtgBoom.rotation.z = -Math.PI / 3;
  rtgBoom.position.set(0.16, -0.09, 0.08);
  group.add(rtgBoom);

  group.scale.setScalar(1.3);
  return group;
}
