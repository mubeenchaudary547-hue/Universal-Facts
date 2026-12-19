import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CelestialBodyData,
  CustomMarker,
  EARTH_LANDMARKS,
  GALAXY_CATALOG,
  GeoLandmark,
  LabSubMode,
  MARS_LANDMARKS,
  NOTABLE_STARS,
  SOLAR_BODIES,
  SPACECRAFT_CATALOG,
  ViewMode,
} from '../data/astronomicalData';
import { getSolarSubpoint, solveKepler } from './physics';
import {
  createISSModel,
  createJWSTModel,
  createMarsOrbiterModel,
  createVoyagerModel,
} from './spacecraft';
import {
  createEarthTextures,
  createGlowSpriteTexture,
  createMarsTextures,
  createPlanetTexture,
  createRingTexture,
  fetchEsriEarthMosaic,
} from './textures';

export interface SelectionPayload {
  type: 'celestial' | 'landmark' | 'marker' | 'globe-point';
  data?: CelestialBodyData | GeoLandmark | CustomMarker;
  lat?: number;
  lon?: number;
  body?: 'earth' | 'mars';
}

export interface LabParams {
  bhMassSolar: number; // 1 to 100 (scaled in log for Gargantua visual)
  showPhotonRays: boolean;
  showDisk: boolean;
  bhSpin: number; // 0 to 0.998
  wormholeThroat: number; // 0.6 to 2.2
  showFlammGrid: boolean;
  wormholeSide: 'A' | 'B';
  millerWaveHeight: number; // 0.2 to 2.0
  tesseractAutoRotate: boolean;
  tesseractProjDist: number; // 2.4 to 5.5
  tesseractAngles: {
    xy: number;
    xz: number;
    xw: number;
    yz: number;
    yw: number;
    zw: number;
  };
  gravityWellMass: number; // 1 to 20
  gravityWellRadiusRs: number; // 1.05 to 10
}

export interface EngineCallbacks {
  onSelect: (payload: SelectionPayload) => void;
  onImageryStatus?: (status: 'procedural' | 'loading' | 'satellite' | 'fallback', message?: string) => void;
  onHoverCoords?: (coords: { lat: number; lon: number; body: 'earth' | 'mars' } | null) => void;
  onTesseractVertices?: (verts: number[][]) => void;
}

// Reusable temp objects to avoid GC allocation inside the animation loop
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

export function latLonToVector3(latDeg: number, lonDeg: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  // Matches Three.js SphereGeometry UV convention (lon=0 sits at +X rotated cleanly so lat/lon match equirectangular maps)
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  out.set(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
  return out;
}

export function vector3ToLatLon(vec: THREE.Vector3): { lat: number; lon: number } {
  const n = vec.clone().normalize();
  const lat = 90 - (Math.acos(THREE.MathUtils.clamp(n.y, -1, 1)) * 180) / Math.PI;
  let lon = (Math.atan2(n.z, -n.x) * 180) / Math.PI - 180;
  while (lon < -180) lon += 360;
  while (lon > 180) lon -= 360;
  return { lat, lon };
}

function makeAtmosphereMaterial(colorHex: string, intensity = 0.72, power = 3.2): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: intensity },
      uPower: { value: power },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uPower;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        float rim = 1.0 - max(0.0, dot(normalize(vViewPos), vNormal));
        float glow = pow(rim, uPower) * uIntensity;
        gl_FragColor = vec4(uColor, glow);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class UniverseEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private maxAniso: number;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Scene mode roots
  private groups: Record<ViewMode, THREE.Group> = {
    universe: new THREE.Group(),
    galaxy: new THREE.Group(),
    solar: new THREE.Group(),
    earth: new THREE.Group(),
    mars: new THREE.Group(),
    lab: new THREE.Group(),
  };
  private labGroups: Record<LabSubMode, THREE.Group> = {
    gargantua: new THREE.Group(),
    wormhole: new THREE.Group(),
    miller: new THREE.Group(),
    tesseract: new THREE.Group(),
    timedilation: new THREE.Group(),
  };

  private currentMode: ViewMode = 'solar';
  private currentLabMode: LabSubMode = 'gargantua';
  private paused = false;
  private timeSpeed = 1;
  private simTimeDays = 0;
  private expandedScale = false;
  private pinPlacementMode = false;
  private measureMode = false;
  private showOrbits = true;
  private showGraticule = true;
  private showMarsWire = false;
  private solarFollowingId: string | null = null;

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = new THREE.Vector2();
  private lastHoverCheck = 0;

  // Camera transition state (smooth exponential damping)
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;

  // Scene references for animation & updates
  private starfieldBg!: THREE.Points;
  private glowTex: THREE.CanvasTexture;
  private solarBodyMeshes = new Map<string, { group: THREE.Group; mesh: THREE.Mesh; data: CelestialBodyData; orbitLine?: THREE.Line }>();
  private solarSunUniforms?: { uTime: { value: number } };
  private asteroidBelt?: THREE.InstancedMesh;
  private cometGroup?: THREE.Group;
  private cometTail?: THREE.Mesh;
  private galaxyPoints?: THREE.Points;
  private universeGalaxies = new Map<string, THREE.Object3D>();
  private clickableObjects: THREE.Object3D[] = [];

  // Earth & Mars refs
  private earthGlobe!: THREE.Mesh;
  private earthClouds!: THREE.Mesh;
  private earthMat!: THREE.MeshStandardMaterial;
  private earthProceduralTex!: THREE.CanvasTexture;
  private earthSatelliteTex: THREE.CanvasTexture | null = null;
  private earthSunLight!: THREE.DirectionalLight;
  private earthGraticule!: THREE.Group;
  private earthMarkersGroup = new THREE.Group();
  private earthCustomMarkersGroup = new THREE.Group();
  private earthISS!: THREE.Group;
  private earthHubble!: THREE.Group;
  private earthJWST!: THREE.Group;
  private earthMeasureLine?: THREE.Line;

  private marsGlobe!: THREE.Mesh;
  private marsWire!: THREE.Mesh;
  private marsMarkersGroup = new THREE.Group();
  private marsCustomMarkersGroup = new THREE.Group();
  private marsOrbiter!: THREE.Group;
  private marsMeasureLine?: THREE.Line;

  private measurePoints: Array<{ body: 'earth' | 'mars'; lat: number; lon: number }> = [];

  // Lab refs
  private bhUniforms?: {
    uTime: { value: number };
    uMassScale: { value: number };
    uSpin: { value: number };
    uShowDisk: { value: number };
    uResolution: { value: THREE.Vector2 };
  };
  private bhPlane?: THREE.Mesh;
  private bhPhotonRays?: THREE.Group;
  private wormholeUniforms?: {
    uTime: { value: number };
    uThroat: { value: number };
    uSide: { value: number };
  };
  private wormholeFlammGrid?: THREE.LineSegments;
  private wormholeSphere?: THREE.Mesh;
  private millerOceanUniforms?: {
    uTime: { value: number };
    uWaveHeight: { value: number };
  };
  private millerBackdropUniforms?: { uTime: { value: number } };
  private tesseractLines!: THREE.LineSegments;
  private tesseractNodes!: THREE.InstancedMesh;
  private tesseractEdgePairs: Array<[number, number]> = [];
  private tesseractBaseVerts: number[][] = [];
  private tesseractInnerFaces!: THREE.Mesh;
  private tesseractAutoAngle = 0;
  private gravityWellMesh?: THREE.Mesh;
  private gravityWellProbe?: THREE.Mesh;

  private labParams: LabParams = {
    bhMassSolar: 35,
    showPhotonRays: true,
    showDisk: true,
    bhSpin: 0.9,
    wormholeThroat: 1.35,
    showFlammGrid: true,
    wormholeSide: 'A',
    millerWaveHeight: 1.15,
    tesseractAutoRotate: true,
    tesseractProjDist: 3.3,
    tesseractAngles: { xy: 0, xz: 0.3, xw: 0.5, yz: 0.2, yw: 0.4, zw: 0 },
    gravityWellMass: 8,
    gravityWellRadiusRs: 2.2,
  };

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x04060a, 1);

    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04060a);

    // Procedural RoomEnvironment so metallic PBR spacecraft reflect authentically
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.05, 4000);
    this.camera.position.set(0, 32, 74);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.055;
    this.controls.minDistance = 0.8;
    this.controls.maxDistance = 420;
    this.controls.enablePan = true;

    // Cancel automatic camera glide if user grabs controls
    this.controls.addEventListener('start', () => {
      this.camGoalPos = null;
      this.camGoalTarget = null;
    });

    // Global soft fill light so shaded planet limbs remain readable
    const hemiLight = new THREE.HemisphereLight(0xaecbff, 0x1b2234, 0.42);
    this.scene.add(hemiLight);

    this.glowTex = createGlowSpriteTexture();

    this.buildBackgroundStarfield();

    // Add all scene mode roots
    (Object.keys(this.groups) as ViewMode[]).forEach((k) => {
      this.groups[k].visible = k === this.currentMode;
      this.scene.add(this.groups[k]);
    });
    (Object.keys(this.labGroups) as LabSubMode[]).forEach((k) => {
      this.labGroups[k].visible = k === this.currentLabMode;
      this.groups.lab.add(this.labGroups[k]);
    });

    // Build all 6 rich interactive modules
    this.buildUniverseScene();
    this.buildGalaxyScene();
    this.buildSolarSystemScene();
    this.buildEarthGlobeScene();
    this.buildMarsGlobeScene();
    this.buildLabScenes();

    // Pre-warm shaders on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind pointer events
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('webglcontextlost', this.handleContextLost);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.setMode('solar', false);
    this.startLoop();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.bhUniforms) {
      this.bhUniforms.uResolution.value.set(width, height);
    }
  }

  private buildBackgroundStarfield() {
    const count = 4200;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    let seed = 777;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      const r = 600 + rand() * 800;
      const theta = Math.acos(2 * rand() - 1);
      const phi = rand() * Math.PI * 2;
      positions[i * 3] = r * Math.sin(theta) * Math.cos(phi);
      positions[i * 3 + 1] = r * Math.cos(theta);
      positions[i * 3 + 2] = r * Math.sin(theta) * Math.sin(phi);

      const spec = rand();
      if (spec < 0.15) _color.setHex(0xb8d4ff);
      else if (spec < 0.72) _color.setHex(0xf1f5f9);
      else if (spec < 0.9) _color.setHex(0xffe7c2);
      else _color.setHex(0xf7be8a);
      const dim = 0.55 + rand() * 0.45;
      colors[i * 3] = _color.r * dim;
      colors[i * 3 + 1] = _color.g * dim;
      colors[i * 3 + 2] = _color.b * dim;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 2.1,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.starfieldBg = new THREE.Points(geo, mat);
    this.scene.add(this.starfieldBg);
  }

  private buildUniverseScene() {
    const group = this.groups.universe;

    // Cosmic web faint filament points
    const webCount = 3200;
    const webPos = new Float32Array(webCount * 3);
    const webCol = new Float32Array(webCount * 3);
    let seed = 104;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const hubs = GALAXY_CATALOG.map((g) => g.pos3D || [0, 0, 0]);
    for (let i = 0; i < webCount; i++) {
      const a = hubs[Math.floor(rand() * hubs.length)];
      const b = hubs[Math.floor(rand() * hubs.length)];
      const t = rand();
      const spread = 5 + rand() * 14;
      webPos[i * 3] = THREE.MathUtils.lerp(a[0], b[0], t) + (rand() - 0.5) * spread;
      webPos[i * 3 + 1] = THREE.MathUtils.lerp(a[1], b[1], t) + (rand() - 0.5) * spread;
      webPos[i * 3 + 2] = THREE.MathUtils.lerp(a[2], b[2], t) + (rand() - 0.5) * spread;
      _color.set(t > 0.5 ? '#6A9BFF' : '#D9B98A');
      webCol[i * 3] = _color.r * 0.55;
      webCol[i * 3 + 1] = _color.g * 0.55;
      webCol[i * 3 + 2] = _color.b * 0.55;
    }
    const webGeo = new THREE.BufferGeometry();
    webGeo.setAttribute('position', new THREE.BufferAttribute(webPos, 3));
    webGeo.setAttribute('color', new THREE.BufferAttribute(webCol, 3));
    const webMat = new THREE.PointsMaterial({
      size: 0.75,
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    group.add(new THREE.Points(webGeo, webMat));

    // Faint connecting filament lines between supercluster members
    const linePts: number[] = [];
    const pairs: Array<[number, number]> = [
      [0, 1], [1, 2], [0, 3], [0, 4], [0, 5], [0, 6], [4, 7], [5, 7],
    ];
    pairs.forEach(([ia, ib]) => {
      const a = hubs[ia];
      const b = hubs[ib];
      if (a && b) linePts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    });
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    group.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14 })));

    // Build clickable 3D catalogued galaxies
    GALAXY_CATALOG.forEach((gal, idx) => {
      const holder = new THREE.Group();
      const [gx, gy, gz] = gal.pos3D || [0, 0, 0];
      holder.position.set(gx, gy, gz);

      // Core glow sprite
      const spriteMat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: new THREE.Color(gal.color),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Sprite(spriteMat);
      const scale = gal.id === 'milky-way' ? 9.5 : gal.id === 'm87' ? 12 : 7.5;
      core.scale.set(scale, scale * 0.85, 1);
      holder.add(core);

      // Miniature 3D spiral particle disk for non-elliptical galaxies
      const isElliptical = gal.classification?.includes('Elliptical');
      const pCount = isElliptical ? 450 : 650;
      const pPos = new Float32Array(pCount * 3);
      const pCol = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        const r = Math.pow(rand(), 0.72) * (scale * 0.65);
        const angle = isElliptical ? rand() * Math.PI * 2 : (i % 2) * Math.PI + r * 0.85 + (rand() - 0.5) * 0.55;
        const ySpread = isElliptical ? (rand() - 0.5) * r * 0.7 : (rand() - 0.5) * 0.45;
        pPos[i * 3] = Math.cos(angle) * r;
        pPos[i * 3 + 1] = ySpread;
        pPos[i * 3 + 2] = Math.sin(angle) * r;
        _color.set(gal.color).lerp(new THREE.Color('#FFFFFF'), Math.max(0, 1 - r / (scale * 0.45)));
        pCol[i * 3] = _color.r;
        pCol[i * 3 + 1] = _color.g;
        pCol[i * 3 + 2] = _color.b;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
      const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({
        size: 0.42,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      pts.rotation.set(idx * 0.35, idx * 0.7, idx * 0.2);
      holder.add(pts);

      // Invisible generous proxy hit sphere for reliable raycasting
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(scale * 0.55, 10, 10),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitMesh.userData = { mode: 'universe', type: 'celestial', data: gal };
      holder.add(hitMesh);
      this.clickableObjects.push(hitMesh);

      // Home marker ring on Milky Way
      if (gal.id === 'milky-way') {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(4.8, 5.15, 48),
          new THREE.MeshBasicMaterial({ color: 0xe5a93c, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
        );
        ring.rotation.x = Math.PI / 2;
        holder.add(ring);
      }

      this.universeGalaxies.set(gal.id, holder);
      group.add(holder);
    });
  }

  private buildGalaxyScene() {
    const group = this.groups.galaxy;
    const count = 18000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    let seed = 2025;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const arms = 4;
    const maxRadius = 48;
    const innerCol = new THREE.Color('#FFD9A0');
    const armCol = new THREE.Color('#7EB6FF');
    const outerCol = new THREE.Color('#4B6FA8');

    for (let i = 0; i < count; i++) {
      const u = rand();
      const radius = Math.pow(u, 0.85) * maxRadius;
      const armIndex = i % arms;
      const armAngle = (armIndex / arms) * Math.PI * 2;
      const swirl = radius * 0.145;
      const scatter = (Math.pow(rand(), 1.8) * (rand() > 0.5 ? 1 : -1)) * (0.35 + radius * 0.14);
      const angle = armAngle + swirl + scatter * 0.25;

      // Central bulge height thicker than spiral disk
      const bulgeHeight = Math.exp(-radius / 9) * 4.2 + 0.65;
      const y = (rand() - 0.5) * bulgeHeight * (0.4 + rand() * 0.9);

      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      const t = radius / maxRadius;
      if (t < 0.24) {
        _color.copy(innerCol).lerp(new THREE.Color('#FFFFFF'), (0.24 - t) * 2.5);
      } else if (t < 0.7) {
        _color.copy(innerCol).lerp(armCol, (t - 0.24) / 0.46);
      } else {
        _color.copy(armCol).lerp(outerCol, (t - 0.7) / 0.3);
      }
      // Occasional hot pink H-II nebula knots along arms
      if (rand() > 0.985 && radius > 10 && radius < 38) {
        _color.setHex(0xe879a8);
      }
      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.42,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.galaxyPoints = new THREE.Points(geo, mat);
    group.add(this.galaxyPoints);

    // Core Sagittarius A* luminous glow
    const coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffe4b3,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    coreGlow.scale.set(16, 12, 1);
    group.add(coreGlow);

    // Notable star markers inside the Milky Way
    NOTABLE_STARS.forEach((star) => {
      const [sx, sy, sz] = star.pos3D || [0, 0, 0];
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(star.id === 'sgr-a-star' ? 0.85 : 0.45, 16, 16),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(star.color) }),
      );
      dot.position.set(sx, sy, sz);
      dot.userData = { mode: 'galaxy', type: 'celestial', data: star };
      group.add(dot);
      this.clickableObjects.push(dot);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.95, 1.15, 32),
        new THREE.MeshBasicMaterial({ color: star.id === 'sgr-a-star' ? 0xe5a93c : 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(sx, sy, sz);
      group.add(ring);
    });

    // Solar System position ring (Orion Spur, ~26,670 ly from core)
    const solMarker = new THREE.Group();
    solMarker.position.set(15.2, 0.2, 5.2);
    const solRing = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.38, 40),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    solRing.rotation.x = Math.PI / 2;
    solMarker.add(solRing);
    const solHit = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 12), new THREE.MeshBasicMaterial({ visible: false }));
    solHit.userData = { mode: 'galaxy', type: 'celestial', data: SOLAR_BODIES[0] };
    solMarker.add(solHit);
    this.clickableObjects.push(solHit);
    group.add(solMarker);
  }

  private buildSolarSystemScene() {
    const group = this.groups.solar;

    // Heliocentric sunlight
    const sunLight = new THREE.PointLight(0xfff4e0, 2.8, 0, 0.015);
    sunLight.position.set(0, 0, 0);
    group.add(sunLight);

    const sunAmbient = new THREE.AmbientLight(0x334155, 0.35);
    group.add(sunAmbient);

    // Build Sun with granular photosphere + custom GLSL corona
    const sunData = SOLAR_BODIES.find((b) => b.id === 'sun')!;
    const sunTex = createPlanetTexture('sun', this.maxAniso);
    const sunGeo = new THREE.SphereGeometry(sunData.visualRadius || 6, 48, 36);
    const sunMat = new THREE.MeshBasicMaterial({ map: sunTex });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.userData = { mode: 'solar', type: 'celestial', data: sunData };
    const sunGroup = new THREE.Group();
    sunGroup.add(sunMesh);

    this.solarSunUniforms = { uTime: { value: 0 } };
    const coronaMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.solarSunUniforms.uTime,
        uColorA: { value: new THREE.Color('#FFBE5C') },
        uColorB: { value: new THREE.Color('#FF6B1A') },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec3 vPos;
        void main() {
          vPos = position;
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vView = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec3 vPos;
        void main() {
          float rim = pow(1.0 - max(0.0, dot(normalize(vView), vNormal)), 2.5);
          float flicker = 0.88 + 0.12 * sin(vPos.x * 0.9 + uTime * 1.4) * cos(vPos.y * 1.1 - uTime);
          vec3 col = mix(uColorB, uColorA, rim) * flicker;
          gl_FragColor = vec4(col, rim * 0.78);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const corona = new THREE.Mesh(new THREE.SphereGeometry((sunData.visualRadius || 6) * 1.24, 36, 28), coronaMat);
    sunGroup.add(corona);

    const sunGlowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffb347,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sunGlowSprite.scale.set(28, 28, 1);
    sunGroup.add(sunGlowSprite);

    group.add(sunGroup);
    this.clickableObjects.push(sunMesh);
    this.solarBodyMeshes.set('sun', { group: sunGroup, mesh: sunMesh, data: sunData });

    // Pre-create shared Earth & Mars textures
    const earthBundle = createEarthTextures(this.maxAniso, 1024, 512);
    this.earthProceduralTex = earthBundle.albedo;
    const marsBundle = createMarsTextures(this.maxAniso, 1024, 512);

    // Build planets, dwarf planets, moons
    SOLAR_BODIES.forEach((body) => {
      if (body.id === 'sun' || body.category === 'comet') return;
      const isMoon = body.category === 'moon';
      const holder = new THREE.Group();
      const radius = body.visualRadius || 1;
      let mat: THREE.MeshStandardMaterial;

      if (body.id === 'earth') {
        mat = new THREE.MeshStandardMaterial({
          map: earthBundle.albedo,
          bumpMap: earthBundle.bump,
          bumpScale: 0.04,
          roughness: 0.62,
          metalness: 0.08,
        });
      } else if (body.id === 'mars') {
        mat = new THREE.MeshStandardMaterial({
          map: marsBundle.albedo,
          bumpMap: marsBundle.bump,
          bumpScale: 0.05,
          roughness: 0.88,
          metalness: 0.02,
        });
      } else {
        const tex = createPlanetTexture(body.id, this.maxAniso);
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: body.category === 'planet' && (body.id === 'jupiter' || body.id === 'saturn' || body.id === 'uranus' || body.id === 'neptune') ? 0.8 : 0.9,
          metalness: 0.04,
        });
      }

      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, isMoon ? 24 : 36, isMoon ? 18 : 26), mat);
      mesh.rotation.z = THREE.MathUtils.degToRad(body.axialTiltDeg || 0);
      mesh.userData = { mode: 'solar', type: 'celestial', data: body };
      holder.add(mesh);
      this.clickableObjects.push(mesh);

      // Fresnel atmosphere on planets with atmospheres
      if (body.atmosphereColor) {
        const atmo = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.045, 28, 22),
          makeAtmosphereMaterial(body.atmosphereColor, body.id === 'earth' ? 0.65 : 0.42, 3.0),
        );
        holder.add(atmo);
      }

      // Planetary rings (Saturn / Uranus)
      if (body.hasRings) {
        const isUranus = body.id === 'uranus';
        const innerR = radius * (isUranus ? 1.4 : 1.32);
        const outerR = radius * (isUranus ? 1.85 : 2.38);
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 72);
        // Fix UV mapping so ring texture stretches radially
        const posAttr = ringGeo.attributes.position;
        const uvAttr = ringGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const vy = posAttr.getY(i);
          const dist = Math.sqrt(vx * vx + vy * vy);
          const u = (dist - innerR) / (outerR - innerR);
          uvAttr.setXY(i, u, 0.5);
        }
        const ringTex = createRingTexture(this.maxAniso, isUranus);
        const ringMesh = new THREE.Mesh(
          ringGeo,
          new THREE.MeshStandardMaterial({
            map: ringTex,
            transparent: true,
            opacity: isUranus ? 0.55 : 0.92,
            side: THREE.DoubleSide,
            roughness: 0.78,
            metalness: 0.05,
            depthWrite: false,
          }),
        );
        ringMesh.rotation.x = Math.PI / 2;
        ringMesh.rotation.y = THREE.MathUtils.degToRad(body.axialTiltDeg || 0);
        holder.add(ringMesh);
      }

      // Elliptical orbit line for heliocentric bodies & moons
      let orbitLine: THREE.Line | undefined;
      if (body.visualOrbitRadius) {
        orbitLine = this.createOrbitLine(body, isMoon ? 0.24 : 0.22);
        if (isMoon && body.parentId) {
          const parentEntry = this.solarBodyMeshes.get(body.parentId);
          parentEntry?.group.add(orbitLine);
        } else {
          group.add(orbitLine);
        }
      }

      if (isMoon && body.parentId) {
        const parentEntry = this.solarBodyMeshes.get(body.parentId);
        parentEntry?.group.add(holder);
      } else {
        group.add(holder);
      }

      this.solarBodyMeshes.set(body.id, { group: holder, mesh, data: body, orbitLine });
    });

    // Main Asteroid Belt (InstancedMesh of 950 rocky irregular asteroids)
    const beltCount = 950;
    const beltGeo = new THREE.DodecahedronGeometry(0.14, 0);
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x9b9286, roughness: 0.94, metalness: 0.08 });
    this.asteroidBelt = new THREE.InstancedMesh(beltGeo, beltMat, beltCount);
    let seed = 808;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < beltCount; i++) {
      const r = 32.5 + rand() * 7.8;
      const angle = rand() * Math.PI * 2;
      const y = (rand() - 0.5) * 2.2;
      _vec3A.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      _euler.set(rand() * 3, rand() * 3, rand() * 3);
      _quat.setFromEuler(_euler);
      const s = 0.5 + rand() * 1.15;
      _vec3B.set(s, s * (0.6 + rand() * 0.6), s);
      _mat4.compose(_vec3A, _quat, _vec3B);
      this.asteroidBelt.setMatrixAt(i, _mat4);
      const tint = 0.72 + rand() * 0.35;
      _color.setRGB(tint, tint * 0.94, tint * 0.87);
      this.asteroidBelt.setColorAt(i, _color);
    }
    this.asteroidBelt.instanceMatrix.needsUpdate = true;
    if (this.asteroidBelt.instanceColor) this.asteroidBelt.instanceColor.needsUpdate = true;
    this.asteroidBelt.computeBoundingSphere();
    group.add(this.asteroidBelt);

    // 1P/Halley comet with curved luminous ion tail
    const halley = SOLAR_BODIES.find((b) => b.id === 'halley')!;
    this.cometGroup = new THREE.Group();
    const coma = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xbfe8ff }),
    );
    coma.userData = { mode: 'solar', type: 'celestial', data: halley };
    this.cometGroup.add(coma);
    this.clickableObjects.push(coma);

    const tailGeo = new THREE.ConeGeometry(0.9, 6.2, 14, 1, true);
    tailGeo.translate(0, 3.1, 0);
    tailGeo.rotateX(Math.PI / 2);
    this.cometTail = new THREE.Mesh(
      tailGeo,
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.cometGroup.add(this.cometTail);
    const halleyOrbit = this.createOrbitLine(halley, 0.25, 0x38bdf8);
    group.add(halleyOrbit);
    group.add(this.cometGroup);
    this.solarBodyMeshes.set('halley', { group: this.cometGroup, mesh: coma, data: halley, orbitLine: halleyOrbit });

    // Voyager 1 composite spacecraft beyond Neptune
    const voyagerData = SPACECRAFT_CATALOG.find((s) => s.id === 'voyager1')!;
    const voyager = createVoyagerModel();
    voyager.position.set(78, 18, -58);
    voyager.userData = { mode: 'solar', type: 'celestial', data: voyagerData };
    voyager.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.userData = { mode: 'solar', type: 'celestial', data: voyagerData };
        this.clickableObjects.push(c);
      }
    });
    group.add(voyager);

    this.updateSolarPositions();
  }

  private createOrbitLine(body: CelestialBodyData, opacity = 0.22, colorHex?: number): THREE.Line {
    const a = body.visualOrbitRadius || 10;
    const e = body.id === 'halley' ? 0.62 : (body.eccentricity || 0); // compress comet eccentricity so orbit reads cleanly
    const b = a * Math.sqrt(1 - e * e);
    const c = a * e;
    const inc = THREE.MathUtils.degToRad(body.id === 'halley' ? 28 : (body.inclinationDeg || 0));
    const segments = 96;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const E = (i / segments) * Math.PI * 2;
      const x = a * Math.cos(E) - c;
      const z = b * Math.sin(E);
      const y = z * Math.sin(inc);
      const zr = z * Math.cos(inc);
      pts.push(new THREE.Vector3(x, y, zr));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: colorHex ?? (body.category === 'dwarf' ? 0x94a3b8 : 0x64748b),
      transparent: true,
      opacity,
    });
    return new THREE.Line(geo, mat);
  }

  private updateSolarPositions() {
    const scaleFactor = this.expandedScale ? 1.48 : 1.0;
    this.solarBodyMeshes.forEach((entry, id) => {
      const d = entry.data;
      if (id === 'sun') return;
      if (!d.visualOrbitRadius || !d.orbitalPeriodDays) return;

      const isMoon = d.category === 'moon';
      const a = d.visualOrbitRadius * (isMoon ? 1.0 : scaleFactor);
      const e = id === 'halley' ? 0.62 : (d.eccentricity || 0);
      const b = a * Math.sqrt(1 - e * e);
      const c = a * e;
      const inc = THREE.MathUtils.degToRad(id === 'halley' ? 28 : (d.inclinationDeg || 0));

      const M0 = THREE.MathUtils.degToRad(d.meanAnomalyDeg || 0);
      const M = M0 + (this.simTimeDays / d.orbitalPeriodDays) * Math.PI * 2;
      const E = solveKepler(M, e);
      const x = a * Math.cos(E) - c;
      const z = b * Math.sin(E);
      const y = z * Math.sin(inc);
      const zr = z * Math.cos(inc);

      entry.group.position.set(x, y, zr);
      if (entry.orbitLine) {
        entry.orbitLine.visible = this.showOrbits;
        if (!isMoon) entry.orbitLine.scale.setScalar(scaleFactor);
      }

      if (id === 'halley' && this.cometTail) {
        // Ion tail always points radially away from the Sun
        _vec3A.copy(entry.group.position).normalize().add(entry.group.position);
        this.cometTail.lookAt(_vec3A);
      }
    });
  }

  private buildEarthGlobeScene() {
    const group = this.groups.earth;
    const R = 5.0;

    // Realistic sunlight driven by UTC solar subpoint
    this.earthSunLight = new THREE.DirectionalLight(0xfff7e8, 2.35);
    this.earthSunLight.position.set(16, 4, 10);
    group.add(this.earthSunLight);
    const earthFill = new THREE.AmbientLight(0x40587a, 0.55);
    group.add(earthFill);

    const earthBundle = createEarthTextures(this.maxAniso, 1024, 512);
    this.earthProceduralTex = earthBundle.albedo;
    this.earthMat = new THREE.MeshStandardMaterial({
      map: this.earthProceduralTex,
      bumpMap: earthBundle.bump,
      bumpScale: 0.08,
      emissive: new THREE.Color(0xffc970),
      emissiveMap: earthBundle.nightLights,
      emissiveIntensity: 0.25,
      roughness: 0.65,
      metalness: 0.12,
    });
    this.earthGlobe = new THREE.Mesh(new THREE.SphereGeometry(R, 72, 48), this.earthMat);
    this.earthGlobe.userData = { mode: 'earth', type: 'globe', body: 'earth' };
    group.add(this.earthGlobe);
    this.clickableObjects.push(this.earthGlobe);

    // Cloud layer
    this.earthClouds = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.012, 48, 32),
      new THREE.MeshStandardMaterial({
        map: earthBundle.clouds,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        roughness: 0.9,
      }),
    );
    group.add(this.earthClouds);

    // Atmospheric Rayleigh glow shell
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.06, 48, 32),
      makeAtmosphereMaterial('#4EA8FF', 0.85, 3.6),
    );
    group.add(atmo);

    // Geographic lat/lon graticule
    this.earthGraticule = this.createGraticule(R * 1.006, 0x38bdf8, 0.16);
    group.add(this.earthGraticule);

    // Built-in geographic landmarks (Lahore, Islamabad, Karachi, London, NY, Tokyo, etc.)
    this.earthMarkersGroup = new THREE.Group();
    EARTH_LANDMARKS.forEach((lm) => {
      const pin = this.createSurfacePin(R, lm.lat, lm.lon, lm.kind === 'observatory' ? 0x38bdf8 : lm.kind === 'mountain' ? 0xf8fafc : 0xe5a93c, 0.11);
      pin.userData = { mode: 'earth', type: 'landmark', data: lm };
      pin.traverse((c) => {
        c.userData = { mode: 'earth', type: 'landmark', data: lm };
        if ((c as THREE.Mesh).isMesh) this.clickableObjects.push(c);
      });
      this.earthMarkersGroup.add(pin);
    });
    group.add(this.earthMarkersGroup);
    group.add(this.earthCustomMarkersGroup);

    // Orbiting Spacecraft: ISS, Hubble, JWST (clearly labeled schematic orbits)
    const issData = SPACECRAFT_CATALOG.find((s) => s.id === 'iss')!;
    this.earthISS = createISSModel();
    this.earthISS.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.userData = { mode: 'earth', type: 'celestial', data: issData };
        this.clickableObjects.push(c);
      }
    });
    group.add(this.earthISS);
    group.add(this.createTiltedOrbitRing(R + 0.58, THREE.MathUtils.degToRad(51.64), 0xe2e8f0, 0.3));

    const hubbleData = SPACECRAFT_CATALOG.find((s) => s.id === 'hubble')!;
    this.earthHubble = new THREE.Group();
    const hBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 }),
    );
    const hWing = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.01, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide }),
    );
    this.earthHubble.add(hBody, hWing);
    this.earthHubble.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.userData = { mode: 'earth', type: 'celestial', data: hubbleData };
        this.clickableObjects.push(c);
      }
    });
    group.add(this.earthHubble);
    group.add(this.createTiltedOrbitRing(R + 0.88, THREE.MathUtils.degToRad(28.5), 0x60a5fa, 0.24));

    const jwstData = SPACECRAFT_CATALOG.find((s) => s.id === 'jwst')!;
    this.earthJWST = createJWSTModel();
    this.earthJWST.position.set(10.5, 1.4, -3.2);
    this.earthJWST.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.userData = { mode: 'earth', type: 'celestial', data: jwstData };
        this.clickableObjects.push(c);
      }
    });
    group.add(this.earthJWST);

    this.updateEarthSolarLighting();
  }

  private updateEarthSolarLighting() {
    const sub = getSolarSubpoint(new Date());
    latLonToVector3(sub.lat, sub.lon, 24, _vec3A);
    this.earthSunLight.position.copy(_vec3A);
  }

  private buildMarsGlobeScene() {
    const group = this.groups.mars;
    const R = 5.0;

    const marsLight = new THREE.DirectionalLight(0xfff0dd, 2.25);
    marsLight.position.set(14, 6, 12);
    group.add(marsLight);
    group.add(new THREE.AmbientLight(0x3a2620, 0.45));

    const marsBundle = createMarsTextures(this.maxAniso, 1024, 512);
    const marsMat = new THREE.MeshStandardMaterial({
      map: marsBundle.albedo,
      bumpMap: marsBundle.bump,
      bumpScale: 0.14,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.marsGlobe = new THREE.Mesh(new THREE.SphereGeometry(R, 72, 48), marsMat);
    this.marsGlobe.userData = { mode: 'mars', type: 'globe', body: 'mars' };
    group.add(this.marsGlobe);
    this.clickableObjects.push(this.marsGlobe);

    // Optional topographic wireframe overlay
    this.marsWire = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.008, 36, 24),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, wireframe: true, transparent: true, opacity: 0.16 }),
    );
    this.marsWire.visible = false;
    group.add(this.marsWire);

    // Thin dusty Martian atmosphere
    group.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.04, 42, 30), makeAtmosphereMaterial('#DF8D66', 0.45, 3.8)));

    // Lat/lon graticule
    group.add(this.createGraticule(R * 1.005, 0xf59e0b, 0.12));

    // Verified Mars geological landmarks & rovers
    this.marsMarkersGroup = new THREE.Group();
    MARS_LANDMARKS.forEach((lm) => {
      const col = lm.kind === 'rover' ? 0x38bdf8 : lm.kind === 'canyon' ? 0xf59e0b : 0xfef3c7;
      const pin = this.createSurfacePin(R, lm.lat, lm.lon, col, 0.12);
      pin.traverse((c) => {
        c.userData = { mode: 'mars', type: 'landmark', data: lm };
        if ((c as THREE.Mesh).isMesh) this.clickableObjects.push(c);
      });
      this.marsMarkersGroup.add(pin);
    });
    group.add(this.marsMarkersGroup);
    group.add(this.marsCustomMarkersGroup);

    // Mars Reconnaissance Orbiter
    const mroData = SPACECRAFT_CATALOG.find((s) => s.id === 'mro')!;
    this.marsOrbiter = createMarsOrbiterModel();
    this.marsOrbiter.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.userData = { mode: 'mars', type: 'celestial', data: mroData };
        this.clickableObjects.push(c);
      }
    });
    group.add(this.marsOrbiter);
    group.add(this.createTiltedOrbitRing(R + 0.72, THREE.MathUtils.degToRad(92.6), 0xf59e0b, 0.25));
  }

  private createGraticule(radius: number, colorHex: number, opacity: number): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity });
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lon = -180; lon <= 180; lon += 5) {
        pts.push(latLonToVector3(lat, lon, radius));
      }
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
    }
    for (let lon = -180; lon < 180; lon += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -90; lat <= 90; lat += 5) {
        pts.push(latLonToVector3(lat, lon, radius));
      }
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
    }
    return g;
  }

  private createTiltedOrbitRing(radius: number, inclinationRad: number, colorHex: number, opacity: number): THREE.Line {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      const y = z * Math.sin(inclinationRad);
      const zr = z * Math.cos(inclinationRad);
      pts.push(new THREE.Vector3(x, y, zr));
    }
    return new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity }),
    );
  }

  private createSurfacePin(globeR: number, lat: number, lon: number, colorHex: number, size = 0.1): THREE.Group {
    const g = new THREE.Group();
    const pos = latLonToVector3(lat, lon, globeR + 0.015);
    g.position.copy(pos);
    g.lookAt(pos.clone().multiplyScalar(2));

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(size * 0.18, size * 0.1, size * 2.2, 8),
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.z = size * 1.1;
    g.add(stem);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(size * 0.85, 14, 14),
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    head.position.z = size * 2.2;
    g.add(head);

    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(size * 0.7, size * 1.15, 20),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.82 }),
    );
    baseRing.position.z = 0.01;
    g.add(baseRing);

    return g;
  }

  private buildLabScenes() {
    this.buildGargantua();
    this.buildWormhole();
    this.buildMillerPlanet();
    this.buildTesseract();
    this.buildGravityWell();
  }

  private buildGargantua() {
    const group = this.labGroups.gargantua;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);

    this.bhUniforms = {
      uTime: { value: 0 },
      uMassScale: { value: 1.0 },
      uSpin: { value: this.labParams.bhSpin },
      uShowDisk: { value: 1.0 },
      uResolution: { value: new THREE.Vector2(width, height) },
    };

    // High-impact ray-marched relativistic gravitational lensing shader
    const bhMat = new THREE.ShaderMaterial({
      uniforms: this.bhUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uMassScale;
        uniform float uSpin;
        uniform float uShowDisk;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec2 uv = (vUv - 0.5) * 2.0;
          float r = length(uv);
          float rs = 0.255 * uMassScale;
          float angle = atan(uv.y, uv.x);

          // Gravitational lensing deflection approximation for backdrop stars
          float bend = (rs * rs * 1.45) / max(r * r, 0.008);
          vec2 lensedUv = uv * (1.0 - min(bend, 0.72));
          float starGrid = step(0.9965, hash(floor(lensedUv * 120.0)));
          vec3 col = vec3(starGrid * 0.82);

          // Relativistic accretion disk (primary equatorial + gravitationally bent upper & lower arches)
          if (uShowDisk > 0.5) {
            float doppler = 1.0 + uSpin * 0.52 * (-uv.x / max(r, 0.1));
            float swirl = fbm(vec2(r * 9.0 - uTime * 0.15, angle * 3.0 + uTime * 0.55));
            float swirl2 = fbm(vec2(r * 16.0, angle * 6.0 - uTime * 0.8));

            // Horizontal main disk
            float diskThickness = 0.032 + 0.045 * smoothstep(rs, rs * 3.2, abs(uv.x));
            float horizMask = exp(-pow(uv.y / diskThickness, 2.0));
            float radialDisk = smoothstep(rs * 0.96, rs * 1.25, abs(uv.x)) * (1.0 - smoothstep(rs * 2.6, rs * 3.85, abs(uv.x)));
            float horizDisk = horizMask * radialDisk * (0.62 + 0.65 * swirl + 0.3 * swirl2);

            // Gravitationally lensed upper & lower Einstein arches over the shadow
            float archR = rs * 1.18 + abs(uv.y) * 0.05;
            float archMask = exp(-pow((r - archR) / (0.095 * uMassScale), 2.0));
            float topBot = smoothstep(0.0, 0.25, abs(uv.y) / max(r, 0.01));
            float archDisk = archMask * topBot * (0.58 + 0.55 * swirl);

            // Thin razor-sharp photon ring
            float photonRing = exp(-pow((r - rs * 1.015) / (0.012 * uMassScale), 2.0)) * 1.65;

            float intensity = (horizDisk * 1.35 + archDisk * 1.05 + photonRing) * doppler;
            vec3 hotCore = vec3(1.0, 0.94, 0.80);
            vec3 goldMid = vec3(0.95, 0.66, 0.24);
            vec3 amberEdge = vec3(0.76, 0.34, 0.12);
            vec3 diskCol = mix(amberEdge, goldMid, clamp(intensity * 0.72, 0.0, 1.0));
            diskCol = mix(diskCol, hotCore, clamp(pow(intensity * 0.68, 2.2), 0.0, 1.0));
            col += diskCol * intensity;
          }

          // Absolute Event Horizon Shadow
          float shadow = smoothstep(rs * 0.97, rs * 0.995, r);
          col *= shadow;
          // Subtle thin bright inner photon rim
          float innerGlow = exp(-pow((r - rs * 1.002) / 0.008, 2.0)) * (uShowDisk > 0.5 ? 0.9 : 0.35);
          col += vec3(1.0, 0.82, 0.48) * innerGlow;

          float alpha = clamp(length(col) * 1.15 + (1.0 - shadow), 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.bhPlane = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), bhMat);
    group.add(this.bhPlane);

    // 3D bent photon trajectory geodesics overlay
    this.bhPhotonRays = new THREE.Group();
    const impacts = [2.9, 3.6, 4.5, 5.8, -2.9, -3.6, -4.5, -5.8];
    impacts.forEach((b) => {
      const pts: THREE.Vector3[] = [];
      const deflection = 6.2 / Math.abs(b);
      for (let i = 0; i <= 60; i++) {
        const t = (i / 60 - 0.5) * 20;
        const r = Math.sqrt(t * t + b * b);
        const pull = (deflection * Math.sign(b)) / (1 + (t * t) / 9);
        const y = b - pull * (t > 0 ? 0.85 : 0.25);
        pts.push(new THREE.Vector3(t, y * 0.65, Math.sin(r * 0.2) * 0.35));
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48 }),
      );
      this.bhPhotonRays!.add(line);
    });
    group.add(this.bhPhotonRays);
  }

  private buildWormhole() {
    const group = this.labGroups.wormhole;
    this.wormholeUniforms = {
      uTime: { value: 0 },
      uThroat: { value: this.labParams.wormholeThroat },
      uSide: { value: 0 },
    };

    // Morris–Thorne spherical wormhole throat shader
    const whMat = new THREE.ShaderMaterial({
      uniforms: this.wormholeUniforms,
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vView = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uSide;
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vView);
          float ndv = max(0.0, dot(n, v));
          float fresnel = pow(1.0 - ndv, 2.6);

          // Warped view into distant galaxy across the throat
          vec2 warpUv = n.xy * (1.2 / (ndv + 0.32)) + vec2(uTime * 0.03, -uTime * 0.02);
          float nebula = sin(warpUv.x * 3.1) * cos(warpUv.y * 2.8) * 0.5 + 0.5;
          float band = exp(-pow((warpUv.y + warpUv.x * 0.35) * 1.6, 2.0));
          vec3 sideACol = mix(vec3(0.05, 0.14, 0.32), vec3(0.92, 0.68, 0.30), band * 0.85 + nebula * 0.25);
          vec3 sideBCol = mix(vec3(0.08, 0.20, 0.24), vec3(0.32, 0.78, 0.98), band * 0.8 + nebula * 0.3);
          vec3 interior = mix(sideACol, sideBCol, uSide);

          float stars = step(0.988, hash(floor(warpUv * 26.0)));
          interior += vec3(stars * 0.95);

          vec3 rim = vec3(0.55, 0.85, 1.0) * fresnel * 1.35;
          gl_FragColor = vec4(interior + rim, 1.0);
        }
      `,
    });
    this.wormholeSphere = new THREE.Mesh(new THREE.SphereGeometry(2.6, 64, 48), whMat);
    group.add(this.wormholeSphere);

    // Subtle outer gravitational lensing shell
    group.add(new THREE.Mesh(new THREE.SphereGeometry(3.25, 42, 32), makeAtmosphereMaterial('#7DD3FC', 0.62, 4.0)));

    // Flamm's paraboloid embedding grid illustrating spatial curvature
    const gridPts: number[] = [];
    const rings = 12;
    const radials = 24;
    for (let rIdx = 0; rIdx < rings; rIdx++) {
      const r = 2.6 + rIdx * 1.05;
      const y = -5.8 + 2.8 * Math.sqrt(Math.max(0, r - 2.4));
      for (let aIdx = 0; aIdx < radials; aIdx++) {
        const a1 = (aIdx / radials) * Math.PI * 2;
        const a2 = ((aIdx + 1) / radials) * Math.PI * 2;
        gridPts.push(
          Math.cos(a1) * r, y, Math.sin(a1) * r,
          Math.cos(a2) * r, y, Math.sin(a2) * r,
        );
        // Mirror lower sheet
        gridPts.push(
          Math.cos(a1) * r, -y - 6.0, Math.sin(a1) * r,
          Math.cos(a2) * r, -y - 6.0, Math.sin(a2) * r,
        );
        if (rIdx < rings - 1) {
          const rNext = 2.6 + (rIdx + 1) * 1.05;
          const yNext = -5.8 + 2.8 * Math.sqrt(Math.max(0, rNext - 2.4));
          gridPts.push(
            Math.cos(a1) * r, y, Math.sin(a1) * r,
            Math.cos(a1) * rNext, yNext, Math.sin(a1) * rNext,
          );
          gridPts.push(
            Math.cos(a1) * r, -y - 6.0, Math.sin(a1) * r,
            Math.cos(a1) * rNext, -yNext - 6.0, Math.sin(a1) * rNext,
          );
        }
      }
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
    this.wormholeFlammGrid = new THREE.LineSegments(
      gridGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.34 }),
    );
    this.wormholeFlammGrid.position.y = 3.0;
    group.add(this.wormholeFlammGrid);
  }

  private buildMillerPlanet() {
    const group = this.labGroups.miller;

    // Dramatic tidal ocean horizon plane with animated wave crests
    this.millerOceanUniforms = {
      uTime: { value: 0 },
      uWaveHeight: { value: this.labParams.millerWaveHeight },
    };
    const oceanGeo = new THREE.PlaneGeometry(80, 80, 96, 96);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.ShaderMaterial({
      uniforms: this.millerOceanUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uWaveHeight;
        varying float vElev;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          // Towering Gargantua-driven tidal swell + surface ripples
          float swell = sin(p.x * 0.14 + uTime * 0.65) * 1.15 * uWaveHeight;
          float tidalWall = exp(-pow((p.z + 18.0 - mod(uTime * 2.2, 42.0)) / 4.2, 2.0)) * 5.2 * uWaveHeight;
          float chop = sin(p.x * 0.8 + uTime * 1.9) * cos(p.z * 0.7 - uTime * 1.5) * 0.28 * uWaveHeight;
          p.y = swell + tidalWall + chop - 2.2;
          vElev = p.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        varying float vElev;
        varying vec2 vUv;
        void main() {
          float crest = smoothstep(-1.0, 4.2, vElev);
          vec3 deep = vec3(0.05, 0.12, 0.20);
          vec3 mid = vec3(0.14, 0.28, 0.36);
          vec3 foam = vec3(0.84, 0.88, 0.92);
          vec3 col = mix(deep, mid, smoothstep(-2.5, 0.5, vElev));
          col = mix(col, foam, pow(crest, 2.2) * 0.85);
          // Horizon atmospheric amber haze
          float distFade = smoothstep(0.0, 0.5, length(vUv - 0.5));
          col = mix(col, vec3(0.24, 0.22, 0.20), distFade * 0.55);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    group.add(new THREE.Mesh(oceanGeo, oceanMat));

    // Looming Gargantua black hole silhouette overhead
    this.millerBackdropUniforms = { uTime: { value: 0 } };
    const skyBH = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.ShaderMaterial({
        uniforms: this.millerBackdropUniforms,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main(){
            vec2 uv = (vUv - 0.5) * 2.0;
            float r = length(uv);
            float shadow = smoothstep(0.42, 0.44, r);
            float ring = exp(-pow((r - 0.46) / 0.045, 2.0));
            float horiz = exp(-pow(uv.y / 0.06, 2.0)) * smoothstep(0.38, 0.5, abs(uv.x)) * (1.0 - smoothstep(0.75, 0.98, abs(uv.x)));
            float pulse = 0.9 + 0.1 * sin(uTime * 1.4 + uv.x * 6.0);
            vec3 col = vec3(0.95, 0.72, 0.34) * (ring * 1.1 + horiz * 1.4) * pulse;
            float a = clamp(length(col) + (1.0 - shadow) * 0.92, 0.0, 1.0);
            gl_FragColor = vec4(col, a);
          }
        `,
        transparent: true,
        depthWrite: false,
      }),
    );
    skyBH.position.set(0, 13.5, -36);
    group.add(skyBH);
  }

  private buildTesseract() {
    const group = this.labGroups.tesseract;
    // Generate 16 vertices of 4D hypercube: (±1, ±1, ±1, ±1)
    this.tesseractBaseVerts = [];
    for (let i = 0; i < 16; i++) {
      this.tesseractBaseVerts.push([
        i & 1 ? 1 : -1,
        i & 2 ? 1 : -1,
        i & 4 ? 1 : -1,
        i & 8 ? 1 : -1,
      ]);
    }
    // 32 edges connecting vertices differing by exactly 1 bit
    this.tesseractEdgePairs = [];
    for (let i = 0; i < 16; i++) {
      for (let j = i + 1; j < 16; j++) {
        const diff = i ^ j;
        if (diff && (diff & (diff - 1)) === 0) {
          this.tesseractEdgePairs.push([i, j]);
        }
      }
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.tesseractEdgePairs.length * 6), 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.tesseractEdgePairs.length * 6), 3));
    this.tesseractLines = new THREE.LineSegments(
      lineGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92 }),
    );
    group.add(this.tesseractLines);

    const nodeGeo = new THREE.SphereGeometry(0.16, 16, 16);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xe5a93c,
      emissive: 0xe5a93c,
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.2,
    });
    this.tesseractNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, 16);
    group.add(this.tesseractNodes);

    // Subtle glowing translucent inner cube face proxy
    this.tesseractInnerFaces = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 1.8, 1.8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.06, wireframe: false, depthWrite: false }),
    );
    group.add(this.tesseractInnerFaces);

    this.updateTesseract(0);
  }

  private updateTesseract(dt: number) {
    if (this.labParams.tesseractAutoRotate && !this.paused) {
      this.tesseractAutoAngle += dt * 0.42;
    }
    const a = this.labParams.tesseractAngles;
    const xw = a.xw + this.tesseractAutoAngle;
    const yz = a.yz + this.tesseractAutoAngle * 0.4;
    const zw = a.zw + this.tesseractAutoAngle * 0.65;
    const xy = a.xy;
    const xz = a.xz;
    const yw = a.yw;

    const projDist = this.labParams.tesseractProjDist;
    const projected: THREE.Vector3[] = [];
    const rotated4D: number[][] = [];

    const rot = (v: number[], i: number, j: number, theta: number) => {
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const vi = v[i];
      const vj = v[j];
      v[i] = vi * c - vj * s;
      v[j] = vi * s + vj * c;
    };

    for (let k = 0; k < 16; k++) {
      const v = [...this.tesseractBaseVerts[k]];
      rot(v, 0, 1, xy);
      rot(v, 0, 2, xz);
      rot(v, 0, 3, xw);
      rot(v, 1, 2, yz);
      rot(v, 1, 3, yw);
      rot(v, 2, 3, zw);
      rotated4D.push(v);

      // Perspective projection R^4 -> R^3
      const wScale = 3.2 / Math.max(0.5, projDist - v[3]);
      projected.push(new THREE.Vector3(v[0] * wScale * 1.45, v[1] * wScale * 1.45, v[2] * wScale * 1.45));
      _vec3A.copy(projected[k]);
      const ns = 0.65 + (wScale * 0.25);
      _vec3B.setScalar(ns);
      _quat.identity();
      _mat4.compose(_vec3A, _quat, _vec3B);
      this.tesseractNodes.setMatrixAt(k, _mat4);
    }
    this.tesseractNodes.instanceMatrix.needsUpdate = true;

    const posArr = this.tesseractLines.geometry.attributes.position.array as Float32Array;
    const colArr = this.tesseractLines.geometry.attributes.color.array as Float32Array;
    const amber = new THREE.Color('#E5A93C');
    const cyan = new THREE.Color('#38BDF8');

    this.tesseractEdgePairs.forEach(([ia, ib], idx) => {
      const pa = projected[ia];
      const pb = projected[ib];
      const base = idx * 6;
      posArr[base] = pa.x;
      posArr[base + 1] = pa.y;
      posArr[base + 2] = pa.z;
      posArr[base + 3] = pb.x;
      posArr[base + 4] = pb.y;
      posArr[base + 5] = pb.z;

      const wa = THREE.MathUtils.clamp((rotated4D[ia][3] + 1.5) / 3.0, 0, 1);
      const wb = THREE.MathUtils.clamp((rotated4D[ib][3] + 1.5) / 3.0, 0, 1);
      _color.copy(cyan).lerp(amber, wa);
      colArr[base] = _color.r;
      colArr[base + 1] = _color.g;
      colArr[base + 2] = _color.b;
      _color.copy(cyan).lerp(amber, wb);
      colArr[base + 3] = _color.r;
      colArr[base + 4] = _color.g;
      colArr[base + 5] = _color.b;
    });
    this.tesseractLines.geometry.attributes.position.needsUpdate = true;
    this.tesseractLines.geometry.attributes.color.needsUpdate = true;

    this.tesseractInnerFaces.rotation.set(xy * 0.5, xw * 0.35, zw * 0.25);

    if (this.callbacks.onTesseractVertices && Math.floor(this.tesseractAutoAngle * 10) % 2 === 0) {
      this.callbacks.onTesseractVertices(rotated4D.slice(0, 8));
    }
  }

  private buildGravityWell() {
    const group = this.labGroups.timedilation;
    const wellGeo = new THREE.PlaneGeometry(24, 24, 48, 48);
    wellGeo.rotateX(-Math.PI / 2);
    const wellMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });
    this.gravityWellMesh = new THREE.Mesh(wellGeo, wellMat);
    group.add(this.gravityWellMesh);

    const centralMass = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0x05070c }),
    );
    centralMass.position.y = -4.2;
    group.add(centralMass);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.32, 36),
      new THREE.MeshBasicMaterial({ color: 0xe5a93c, side: THREE.DoubleSide }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -4.2;
    group.add(ring);

    this.gravityWellProbe = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0xe5a93c, emissive: 0xe5a93c, emissiveIntensity: 0.65 }),
    );
    group.add(this.gravityWellProbe);

    this.updateGravityWell();
  }

  private updateGravityWell() {
    if (!this.gravityWellMesh || !this.gravityWellProbe) return;
    const pos = this.gravityWellMesh.geometry.attributes.position as THREE.BufferAttribute;
    const m = this.labParams.gravityWellMass;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.sqrt(x * x + z * z);
      const depth = -m * 0.72 / Math.sqrt(r * r + 1.2);
      pos.setY(i, depth + 1.8);
    }
    pos.needsUpdate = true;
    const pr = Math.min(10.5, this.labParams.gravityWellRadiusRs * 1.15);
    const py = -m * 0.72 / Math.sqrt(pr * pr + 1.2) + 2.05;
    this.gravityWellProbe.position.set(pr, py, 0);
  }

  public setMode(mode: ViewMode, animate = true) {
    this.currentMode = mode;
    this.solarFollowingId = null;
    (Object.keys(this.groups) as ViewMode[]).forEach((k) => {
      this.groups[k].visible = k === mode;
    });

    if (mode === 'universe') this.setCameraGoal([0, 38, 128], [0, 0, 0], animate);
    else if (mode === 'galaxy') this.setCameraGoal([0, 46, 72], [0, 0, 0], animate);
    else if (mode === 'solar') this.setCameraGoal([0, 34, 78], [0, 0, 0], animate);
    else if (mode === 'earth') {
      this.updateEarthSolarLighting();
      this.flyToLatLon('earth', 31.5204, 74.3587, 13.8, animate);
    } else if (mode === 'mars') {
      this.flyToLatLon('mars', 12, -88, 13.8, animate);
    } else if (mode === 'lab') {
      this.setLabSubMode(this.currentLabMode, animate);
    }
  }

  public setLabSubMode(sub: LabSubMode, animate = true) {
    this.currentLabMode = sub;
    (Object.keys(this.labGroups) as LabSubMode[]).forEach((k) => {
      this.labGroups[k].visible = k === sub;
    });
    if (sub === 'gargantua') this.setCameraGoal([0, 0.8, 16.5], [0, 0, 0], animate);
    else if (sub === 'wormhole') this.setCameraGoal([0, 4.2, 13.5], [0, 0, 0], animate);
    else if (sub === 'miller') this.setCameraGoal([0, 2.2, 14.5], [0, 2.8, -12], animate);
    else if (sub === 'tesseract') this.setCameraGoal([5.2, 3.8, 7.6], [0, 0, 0], animate);
    else if (sub === 'timedilation') this.setCameraGoal([10, 7.5, 16], [0, -1.2, 0], animate);
  }

  public updateLabParams(next: Partial<LabParams>) {
    this.labParams = { ...this.labParams, ...next };
    if (this.bhUniforms) {
      this.bhUniforms.uMassScale.value = 0.65 + (this.labParams.bhMassSolar / 100) * 1.15;
      this.bhUniforms.uSpin.value = this.labParams.bhSpin;
      this.bhUniforms.uShowDisk.value = this.labParams.showDisk ? 1.0 : 0.0;
    }
    if (this.bhPhotonRays) {
      this.bhPhotonRays.visible = this.labParams.showPhotonRays;
    }
    if (this.wormholeSphere) {
      this.wormholeSphere.scale.setScalar(this.labParams.wormholeThroat / 1.35);
    }
    if (this.wormholeFlammGrid) {
      this.wormholeFlammGrid.visible = this.labParams.showFlammGrid;
    }
    if (this.wormholeUniforms) {
      this.wormholeUniforms.uSide.value = this.labParams.wormholeSide === 'B' ? 1.0 : 0.0;
    }
    if (this.millerOceanUniforms) {
      this.millerOceanUniforms.uWaveHeight.value = this.labParams.millerWaveHeight;
    }
    this.updateGravityWell();
  }

  public setPaused(p: boolean) {
    this.paused = p;
  }

  public setTimeSpeed(s: number) {
    this.timeSpeed = s;
  }

  public setExpandedScale(expanded: boolean) {
    this.expandedScale = expanded;
    this.updateSolarPositions();
  }

  public setShowOrbits(show: boolean) {
    this.showOrbits = show;
    this.updateSolarPositions();
  }

  public setShowGraticule(show: boolean) {
    this.showGraticule = show;
    if (this.earthGraticule) this.earthGraticule.visible = show;
  }

  public setShowMarsWire(show: boolean) {
    this.showMarsWire = show;
    if (this.marsWire) this.marsWire.visible = show;
  }

  public setPinPlacementMode(enabled: boolean) {
    this.pinPlacementMode = enabled;
    this.renderer.domElement.style.cursor = enabled ? 'crosshair' : 'grab';
  }

  public setMeasureMode(enabled: boolean) {
    this.measureMode = enabled;
    if (!enabled) {
      this.measurePoints = [];
      if (this.earthMeasureLine) {
        this.groups.earth.remove(this.earthMeasureLine);
        this.earthMeasureLine.geometry.dispose();
        this.earthMeasureLine = undefined;
      }
      if (this.marsMeasureLine) {
        this.groups.mars.remove(this.marsMeasureLine);
        this.marsMeasureLine.geometry.dispose();
        this.marsMeasureLine = undefined;
      }
    }
    this.renderer.domElement.style.cursor = enabled ? 'crosshair' : 'grab';
  }

  public async setEarthImageryMode(mode: 'procedural' | 'satellite') {
    if (mode === 'procedural') {
      this.earthMat.map = this.earthProceduralTex;
      this.earthMat.needsUpdate = true;
      this.callbacks.onImageryStatus?.('procedural', 'Procedural relief & bathymetry map');
      return;
    }
    if (this.earthSatelliteTex) {
      this.earthMat.map = this.earthSatelliteTex;
      this.earthMat.needsUpdate = true;
      this.callbacks.onImageryStatus?.('satellite', 'Esri World Imagery (zoom 2 mosaic)');
      return;
    }
    this.callbacks.onImageryStatus?.('loading', 'Fetching Esri World Imagery tiles...');
    try {
      const tex = await fetchEsriEarthMosaic(this.maxAniso);
      this.earthSatelliteTex = tex;
      this.earthMat.map = tex;
      this.earthMat.needsUpdate = true;
      this.callbacks.onImageryStatus?.('satellite', 'Esri World Imagery (zoom 2 mosaic)');
    } catch {
      this.earthMat.map = this.earthProceduralTex;
      this.earthMat.needsUpdate = true;
      this.callbacks.onImageryStatus?.('fallback', 'Satellite tiles blocked/offline — using procedural relief globe');
    }
  }

  public syncCustomMarkers(markers: CustomMarker[]) {
    this.clearGroup(this.earthCustomMarkersGroup);
    this.clearGroup(this.marsCustomMarkersGroup);
    markers.forEach((m) => {
      if (m.body === 'earth' && m.lat !== undefined && m.lon !== undefined) {
        const pin = this.createSurfacePin(5.0, m.lat, m.lon, 0x38bdf8, 0.125);
        pin.traverse((c) => {
          c.userData = { mode: 'earth', type: 'marker', data: m };
          if ((c as THREE.Mesh).isMesh) this.clickableObjects.push(c);
        });
        this.earthCustomMarkersGroup.add(pin);
      }
      if (m.body === 'mars' && m.lat !== undefined && m.lon !== undefined) {
        const pin = this.createSurfacePin(5.0, m.lat, m.lon, 0x38bdf8, 0.125);
        pin.traverse((c) => {
          c.userData = { mode: 'mars', type: 'marker', data: m };
          if ((c as THREE.Mesh).isMesh) this.clickableObjects.push(c);
        });
        this.marsCustomMarkersGroup.add(pin);
      }
    });
  }

  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      // remove from clickables
      child.traverse((c) => {
        const idx = this.clickableObjects.indexOf(c);
        if (idx >= 0) this.clickableObjects.splice(idx, 1);
      });
    }
  }

  public flyToLatLon(body: 'earth' | 'mars', lat: number, lon: number, dist = 12.2, animate = true) {
    const pos = latLonToVector3(lat, lon, dist);
    this.setCameraGoal([pos.x, pos.y, pos.z], [0, 0, 0], animate);
    if (body === 'earth' && this.currentMode !== 'earth') this.setMode('earth', animate);
    if (body === 'mars' && this.currentMode !== 'mars') this.setMode('mars', animate);
  }

  public focusObject(id: string) {
    if (this.currentMode === 'solar') {
      const entry = this.solarBodyMeshes.get(id);
      if (entry) {
        this.solarFollowingId = id;
        const r = entry.data.visualRadius || 1.5;
        entry.group.getWorldPosition(_vec3A);
        const offset = new THREE.Vector3(r * 3.6 + 2.2, r * 2.1 + 1.1, r * 3.8 + 2.4);
        this.setCameraGoal(
          [_vec3A.x + offset.x, _vec3A.y + offset.y, _vec3A.z + offset.z],
          [_vec3A.x, _vec3A.y, _vec3A.z],
          true,
        );
      }
    } else if (this.currentMode === 'universe') {
      const gal = this.universeGalaxies.get(id);
      if (gal) {
        const p = gal.position;
        this.setCameraGoal([p.x + 14, p.y + 8, p.z + 20], [p.x, p.y, p.z], true);
      }
    } else if (this.currentMode === 'galaxy') {
      const star = NOTABLE_STARS.find((s) => s.id === id);
      if (star?.pos3D) {
        const [x, y, z] = star.pos3D;
        this.setCameraGoal([x + 10, y + 6, z + 14], [x, y, z], true);
      }
    }
  }

  public resetCamera() {
    this.setMode(this.currentMode, true);
  }

  public zoomStep(factor: number) {
    _vec3A.copy(this.camera.position).sub(this.controls.target);
    _vec3A.multiplyScalar(factor);
    const len = THREE.MathUtils.clamp(_vec3A.length(), this.controls.minDistance, this.controls.maxDistance);
    _vec3A.setLength(len).add(this.controls.target);
    this.camGoalPos = _vec3A.clone();
    this.camGoalTarget = this.controls.target.clone();
  }

  private setCameraGoal(pos: [number, number, number], target: [number, number, number], animate: boolean) {
    if (!animate) {
      this.camera.position.set(pos[0], pos[1], pos[2]);
      this.controls.target.set(target[0], target[1], target[2]);
      this.controls.update();
      this.camGoalPos = null;
      this.camGoalTarget = null;
    } else {
      this.camGoalPos = new THREE.Vector3(pos[0], pos[1], pos[2]);
      this.camGoalTarget = new THREE.Vector3(target[0], target[1], target[2]);
    }
  }

  private updatePointer(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.currentMode !== 'earth' && this.currentMode !== 'mars') return;
    const now = performance.now();
    if (now - this.lastHoverCheck < 50) return;
    this.lastHoverCheck = now;
    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const globe = this.currentMode === 'earth' ? this.earthGlobe : this.marsGlobe;
    const hits = this.raycaster.intersectObject(globe, false);
    if (hits.length > 0) {
      const { lat, lon } = vector3ToLatLon(hits[0].point);
      this.callbacks.onHoverCoords?.({ lat, lon, body: this.currentMode });
    } else {
      this.callbacks.onHoverCoords?.(null);
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return; // drag/orbit, not click

    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const activeClickables = this.clickableObjects.filter((obj) => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return obj.userData?.mode === this.currentMode;
    });

    const hits = this.raycaster.intersectObjects(activeClickables, false);
    if (hits.length === 0) return;

    // Prefer pins/landmarks/spacecraft over raw globe surface when NOT in pin placement mode
    const nonGlobeHit = hits.find((h) => h.object.userData?.type !== 'globe');
    if (this.pinPlacementMode || this.measureMode) {
      const globeHit = hits.find((h) => h.object.userData?.type === 'globe');
      if (globeHit && (this.currentMode === 'earth' || this.currentMode === 'mars')) {
        const { lat, lon } = vector3ToLatLon(globeHit.point);
        if (this.measureMode) {
          this.handleMeasureClick(this.currentMode, lat, lon);
        }
        this.callbacks.onSelect({ type: 'globe-point', body: this.currentMode, lat, lon });
        return;
      }
    }

    const picked = nonGlobeHit || hits[0];
    const ud = picked.object.userData;
    if (ud.type === 'globe' && (ud.body === 'earth' || ud.body === 'mars')) {
      const { lat, lon } = vector3ToLatLon(picked.point);
      this.callbacks.onSelect({ type: 'globe-point', body: ud.body, lat, lon });
    } else if (ud.type === 'celestial') {
      this.callbacks.onSelect({ type: 'celestial', data: ud.data });
      if (ud.data?.id) this.focusObject(ud.data.id);
    } else if (ud.type === 'landmark') {
      this.callbacks.onSelect({ type: 'landmark', data: ud.data });
    } else if (ud.type === 'marker') {
      this.callbacks.onSelect({ type: 'marker', data: ud.data });
    }
  };

  private handleMeasureClick(body: 'earth' | 'mars', lat: number, lon: number) {
    this.measurePoints.push({ body, lat, lon });
    if (this.measurePoints.length > 2) {
      this.measurePoints = [{ body, lat, lon }];
    }
    if (this.measurePoints.length === 2 && this.measurePoints[0].body === this.measurePoints[1].body) {
      const [a, b] = this.measurePoints;
      const pts: THREE.Vector3[] = [];
      const va = latLonToVector3(a.lat, a.lon, 5.06);
      const vb = latLonToVector3(b.lat, b.lon, 5.06);
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const p = va.clone().lerp(vb, t).normalize().multiplyScalar(5.06 + Math.sin(t * Math.PI) * 0.35);
        pts.push(p);
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xe5a93c }),
      );
      if (body === 'earth') {
        if (this.earthMeasureLine) {
          this.groups.earth.remove(this.earthMeasureLine);
          this.earthMeasureLine.geometry.dispose();
        }
        this.earthMeasureLine = line;
        this.groups.earth.add(line);
      } else {
        if (this.marsMeasureLine) {
          this.groups.mars.remove(this.marsMeasureLine);
          this.marsMeasureLine.geometry.dispose();
        }
        this.marsMeasureLine = line;
        this.groups.mars.add(line);
      }
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.getElapsedTime();

      if (!this.paused) {
        if (this.currentMode === 'solar') {
          this.simTimeDays += dt * 4.5 * this.timeSpeed;
          this.updateSolarPositions();
          this.solarBodyMeshes.forEach((entry) => {
            entry.mesh.rotation.y += dt * (entry.data.id === 'sun' ? 0.08 : 0.35);
          });
          if (this.asteroidBelt) this.asteroidBelt.rotation.y += dt * 0.008 * this.timeSpeed;
          if (this.solarSunUniforms) this.solarSunUniforms.uTime.value = elapsed;
        } else if (this.currentMode === 'galaxy' && this.galaxyPoints) {
          this.galaxyPoints.rotation.y += dt * 0.018 * this.timeSpeed;
        } else if (this.currentMode === 'universe') {
          this.universeGalaxies.forEach((g, idx) => {
            g.children.forEach((c) => {
              if ((c as THREE.Points).isPoints) {
                c.rotation.y += dt * 0.04;
              }
            });
            void idx;
          });
        } else if (this.currentMode === 'earth') {
          this.earthClouds.rotation.y += dt * 0.012 * this.timeSpeed;
          // Orbit ISS, Hubble, JWST along nominal inclination planes
          const tISS = elapsed * 0.38 * this.timeSpeed;
          this.positionOnInclinedOrbit(this.earthISS, 5.58, THREE.MathUtils.degToRad(51.64), tISS);
          this.positionOnInclinedOrbit(this.earthHubble, 5.88, THREE.MathUtils.degToRad(28.5), -tISS * 0.72 + 1.8);
          this.earthJWST.rotation.y += dt * 0.1;
        } else if (this.currentMode === 'mars') {
          const tMRO = elapsed * 0.32 * this.timeSpeed;
          this.positionOnInclinedOrbit(this.marsOrbiter, 5.72, THREE.MathUtils.degToRad(92.6), tMRO);
        } else if (this.currentMode === 'lab') {
          if (this.currentLabMode === 'gargantua' && this.bhUniforms && this.bhPlane) {
            this.bhUniforms.uTime.value = elapsed * this.timeSpeed;
            this.bhPlane.quaternion.copy(this.camera.quaternion);
          } else if (this.currentLabMode === 'wormhole' && this.wormholeUniforms) {
            this.wormholeUniforms.uTime.value = elapsed * this.timeSpeed;
          } else if (this.currentLabMode === 'miller' && this.millerOceanUniforms && this.millerBackdropUniforms) {
            this.millerOceanUniforms.uTime.value = elapsed * this.timeSpeed;
            this.millerBackdropUniforms.uTime.value = elapsed * this.timeSpeed;
          } else if (this.currentLabMode === 'tesseract') {
            this.updateTesseract(dt * this.timeSpeed);
          }
        }
      }

      // Smooth exponential damping for camera fly-to transitions
      if (this.camGoalPos && this.camGoalTarget) {
        const lambda = 4.8;
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camGoalPos.x, lambda, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camGoalPos.y, lambda, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camGoalPos.z, lambda, dt);
        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camGoalTarget.x, lambda, dt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camGoalTarget.y, lambda, dt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camGoalTarget.z, lambda, dt);
        if (this.camera.position.distanceTo(this.camGoalPos) < 0.08 && this.controls.target.distanceTo(this.camGoalTarget) < 0.05) {
          this.camGoalPos = null;
          this.camGoalTarget = null;
        }
      } else if (this.currentMode === 'solar' && this.solarFollowingId) {
        const entry = this.solarBodyMeshes.get(this.solarFollowingId);
        if (entry) {
          entry.group.getWorldPosition(_vec3C);
          this.controls.target.lerp(_vec3C, Math.min(1, dt * 6));
        }
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) this.afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private positionOnInclinedOrbit(obj: THREE.Object3D, r: number, incRad: number, angle: number) {
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const y = z * Math.sin(incRad);
    const zr = z * Math.cos(incRad);
    obj.position.set(x, y, zr);
    obj.lookAt(0, 0, 0);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    this.controls.dispose();
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          mat.dispose();
        });
      }
    });
    this.glowTex.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
