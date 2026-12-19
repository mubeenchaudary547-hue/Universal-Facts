import * as THREE from 'three';

/**
 * High-resolution procedural equirectangular texture generator.
 * Guarantees zero external 404 dependencies and authentic planetary geography.
 * Always assigns SRGBColorSpace to color maps and max renderer anisotropy.
 */

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hash2D(x: number, y: number, seed = 1337): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4, seed = 1337): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq, seed + i * 31);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function latLonToCanvas(lat: number, lon: number, w: number, h: number): [number, number] {
  const x = ((lon + 180) / 360) * w;
  const y = ((90 - lat) / 180) * h;
  return [x, y];
}

function configureTexture(canvas: HTMLCanvasElement, anisotropy: number, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(anisotropy, 8);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Accurate simplified geographic polygons [lat, lon] so real cities sit on accurate land
const EARTH_CONTINENTS: Array<Array<[number, number]>> = [
  // North America
  [
    [70, -162], [71, -135], [68, -110], [63, -95], [58, -80], [52, -55], [44, -64],
    [40, -73], [35, -75], [29, -81], [25, -81], [29, -85], [29, -95], [22, -97],
    [20, -87], [15, -84], [10, -83], [8, -78], [15, -93], [22, -106], [32, -117],
    [40, -124], [49, -125], [59, -139], [61, -151], [56, -162], [62, -166],
  ],
  // Greenland
  [
    [60, -45], [68, -53], [78, -68], [83, -35], [81, -18], [70, -22], [63, -38],
  ],
  // South America
  [
    [11, -74], [10, -62], [4, -51], [-2, -41], [-8, -35], [-15, -39], [-23, -43],
    [-34, -53], [-42, -64], [-55, -67], [-53, -74], [-40, -74], [-25, -71], [-18, -71],
    [-5, -81], [4, -77], [8, -78],
  ],
  // Europe
  [
    [36, -9], [43, -9], [48, -4], [52, 4], [57, 8], [60, 5], [65, 11], [70, 20],
    [70, 32], [66, 40], [60, 32], [55, 22], [48, 29], [45, 39], [41, 29], [37, 23],
    [40, 18], [45, 13], [41, 14], [38, 16], [43, 5], [40, 0], [36, -5],
  ],
  // UK & Ireland
  [
    [50, -5], [54, -3], [58, -5], [58, -2], [53, 1], [51, 1],
  ],
  // Africa
  [
    [35, -6], [37, 10], [32, 15], [31, 32], [22, 37], [12, 44], [11, 51],
    [0, 42], [-10, 40], [-20, 35], [-34, 25], [-34, 18], [-22, 14], [-10, 13],
    [4, 9], [5, -4], [5, -9], [15, -17], [28, -13],
  ],
  // Madagascar
  [
    [-12, 49], [-16, 50], [-25, 47], [-25, 44], [-17, 44],
  ],
  // Eurasia (Asia including Arabia, Iran, Pakistan, India, China, SE Asia, Siberia)
  [
    [41, 29], [45, 39], [55, 38], [66, 42], [70, 62], [73, 85], [75, 110],
    [72, 140], [68, 175], [61, 165], [55, 141], [48, 141], [42, 132], [38, 127],
    [35, 129], [39, 121], [31, 122], [22, 114], [20, 106], [12, 109], [9, 105],
    [13, 100], [1, 104], [7, 99], [16, 97], [22, 92], [17, 83], [8, 77],
    [15, 74], [23, 69], [25, 67], [25, 61], [27, 56], [26, 50], [21, 59],
    [12, 44], [22, 39], [30, 34], [36, 36], [37, 27], [41, 29],
  ],
  // Sri Lanka
  [
    [9.8, 80], [7.5, 81.8], [5.9, 80.5], [7.8, 79.8],
  ],
  // Japan
  [
    [31, 131], [35, 137], [38, 141], [43, 145], [44, 142], [37, 138], [33, 130],
  ],
  // Indonesia & Borneo
  [
    [5, 95], [-6, 106], [-8, 115], [-6, 114], [0, 102],
  ],
  [
    [6, 117], [1, 119], [-3, 116], [-3, 110], [2, 109],
  ],
  // New Guinea
  [
    [-1, 132], [-6, 148], [-10, 150], [-8, 139], [-3, 133],
  ],
  // Australia
  [
    [-12, 131], [-12, 136], [-15, 136], [-11, 142], [-20, 149], [-28, 153],
    [-37, 150], [-38, 141], [-32, 132], [-34, 115], [-22, 114], [-15, 125],
  ],
  // New Zealand
  [
    [-35, 173], [-41, 175], [-46, 168], [-44, 169], [-37, 174],
  ],
  // Antarctica
  [
    [-68, -180], [-72, -120], [-69, -60], [-71, 0], [-67, 60], [-68, 120],
    [-73, 180], [-90, 180], [-90, -180],
  ],
];

function drawPolygonPath(ctx: CanvasRenderingContext2D, poly: Array<[number, number]>, w: number, h: number) {
  ctx.beginPath();
  poly.forEach(([lat, lon], idx) => {
    const [x, y] = latLonToCanvas(lat, lon, w, h);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

export interface EarthTextureBundle {
  albedo: THREE.CanvasTexture;
  clouds: THREE.CanvasTexture;
  nightLights: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

export function createEarthTextures(anisotropy: number, width = 1024, height = 512): EarthTextureBundle {
  // 1. Albedo ocean & continents
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const ctx = albedoCanvas.getContext('2d')!;

  // Bathymetric ocean base
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0.0, '#1B3A5C');
  oceanGrad.addColorStop(0.2, '#0D2C54');
  oceanGrad.addColorStop(0.5, '#092347');
  oceanGrad.addColorStop(0.8, '#0D2C54');
  oceanGrad.addColorStop(1.0, '#1B3A5C');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle oceanic ridge / shelf texture
  const rand = seededRandom(42);
  for (let i = 0; i < 650; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const r = 8 + rand() * 36;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(26, 78, 130, 0.08)' : 'rgba(6, 20, 44, 0.1)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Continental shelf halo
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(40, 128, 178, 0.35)';
  ctx.fillStyle = '#2B5B3F';
  EARTH_CONTINENTS.forEach((poly) => {
    drawPolygonPath(ctx, poly, width, height);
    ctx.stroke();
  });
  ctx.restore();

  // Base land mask fill
  ctx.save();
  ctx.beginPath();
  EARTH_CONTINENTS.forEach((poly) => {
    poly.forEach(([lat, lon], idx) => {
      const [x, y] = latLonToCanvas(lat, lon, width, height);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  });
  ctx.clip();

  // Latitude biome gradient
  const biomeGrad = ctx.createLinearGradient(0, 0, 0, height);
  biomeGrad.addColorStop(0.0, '#DDE5EC'); // Arctic snow
  biomeGrad.addColorStop(0.11, '#A9B6B9'); // Tundra
  biomeGrad.addColorStop(0.22, '#355A3E'); // Boreal forest
  biomeGrad.addColorStop(0.35, '#597447'); // Temperate
  biomeGrad.addColorStop(0.46, '#265336'); // Tropics
  biomeGrad.addColorStop(0.54, '#245034'); // Equator
  biomeGrad.addColorStop(0.68, '#7A794C'); // Southern savanna
  biomeGrad.addColorStop(0.84, '#9EABAE');
  biomeGrad.addColorStop(0.9, '#E4ECF2'); // Antarctica
  biomeGrad.addColorStop(1.0, '#EEF4F8');
  ctx.fillStyle = biomeGrad;
  ctx.fillRect(0, 0, width, height);

  // Desert belts (Sahara, Arabia, Thar/Pakistan, Australian Outback, Gobi, SW US)
  const deserts: Array<[number, number, number, number, string]> = [
    [23, 12, 130, 52, 'rgba(182, 152, 102, 0.85)'], // Sahara
    [24, 46, 56, 36, 'rgba(186, 154, 104, 0.85)'], // Arabia
    [28, 70, 32, 20, 'rgba(168, 144, 98, 0.65)'], // Thar / Indus dry plains
    [40, 96, 65, 24, 'rgba(160, 138, 102, 0.72)'], // Gobi / Taklamakan
    [-25, 133, 62, 34, 'rgba(176, 118, 76, 0.8)'], // Australia Outback
    [34, -108, 38, 22, 'rgba(158, 126, 86, 0.65)'], // SW US / Sonora
    [-23, 17, 26, 22, 'rgba(165, 130, 88, 0.7)'], // Namib / Kalahari
  ];
  deserts.forEach(([lat, lon, rx, ry, color]) => {
    const [cx, cy] = latLonToCanvas(lat, lon, width, height);
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // High mountain relief (Himalayas/Karakoram/Tibet, Andes, Rockies, Alps)
  const mountains: Array<[number, number, number, number, string]> = [
    [33, 82, 68, 24, 'rgba(130, 122, 112, 0.78)'], // Tibet / Karakoram / Himalayas
    [36, 76, 24, 12, 'rgba(220, 228, 236, 0.55)'], // Karakoram/Himalayan snowcaps
    [-18, -70, 14, 72, 'rgba(128, 116, 102, 0.72)'], // Andes
    [45, -110, 22, 46, 'rgba(126, 118, 104, 0.62)'], // Rockies
    [46, 10, 20, 8, 'rgba(195, 204, 212, 0.5)'], // Alps
  ];
  mountains.forEach(([lat, lon, rx, ry, color]) => {
    const [cx, cy] = latLonToCanvas(lat, lon, width, height);
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Subtle organic micro-detail across land
  for (let i = 0; i < 1600; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const r = 1.5 + rand() * 7;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Crisp subtle coastline edge
  ctx.strokeStyle = 'rgba(12, 28, 44, 0.45)';
  ctx.lineWidth = 1.1;
  EARTH_CONTINENTS.forEach((poly) => {
    drawPolygonPath(ctx, poly, width, height);
    ctx.stroke();
  });

  // Subtle Arctic / Antarctic cap finish
  const northCap = ctx.createLinearGradient(0, 0, 0, height * 0.08);
  northCap.addColorStop(0, 'rgba(232, 240, 248, 0.85)');
  northCap.addColorStop(1, 'rgba(232, 240, 248, 0)');
  ctx.fillStyle = northCap;
  ctx.fillRect(0, 0, width, height * 0.08);

  // 2. Bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, 512, 256);
  bCtx.fillStyle = '#808080';
  EARTH_CONTINENTS.forEach((poly) => {
    drawPolygonPath(bCtx, poly, 512, 256);
    bCtx.fill();
  });
  // Boost Himalayas & Andes elevation
  const [hx, hy] = latLonToCanvas(33, 82, 512, 256);
  const hg = bCtx.createRadialGradient(hx, hy, 2, hx, hy, 34);
  hg.addColorStop(0, '#FFFFFF');
  hg.addColorStop(1, 'rgba(128,128,128,0)');
  bCtx.fillStyle = hg;
  bCtx.beginPath();
  bCtx.arc(hx, hy, 34, 0, Math.PI * 2);
  bCtx.fill();

  // 3. Clouds texture
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 512;
  cloudCanvas.height = 256;
  const cCtx = cloudCanvas.getContext('2d')!;
  const imgData = cCtx.createImageData(512, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 512; x++) {
      const n = fbm((x / 512) * 10, (y / 256) * 5, 4, 71);
      const band = Math.sin((y / 256) * Math.PI * 5) * 0.08;
      const alpha = Math.max(0, Math.min(1, (n + band - 0.52) * 3.1));
      const idx = (y * 512 + x) * 4;
      imgData.data[idx] = 240;
      imgData.data[idx + 1] = 246;
      imgData.data[idx + 2] = 255;
      imgData.data[idx + 3] = Math.floor(alpha * 185);
    }
  }
  cCtx.putImageData(imgData, 0, 0);

  // 4. Night city lights emissive map
  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = 512;
  nightCanvas.height = 256;
  const nCtx = nightCanvas.getContext('2d')!;
  nCtx.fillStyle = '#000000';
  nCtx.fillRect(0, 0, 512, 256);
  const cityClusters: Array<[number, number, number]> = [
    [31.5, 74.3, 14], // Lahore / Punjab / Delhi corridor
    [28.6, 77.2, 16], // Delhi / Indo-Gangetic
    [24.9, 67.0, 9], // Karachi
    [19.0, 72.8, 11], // Mumbai
    [51.5, -0.1, 14], // London / Western Europe
    [48.8, 2.3, 13], // Paris
    [45.5, 9.2, 11], // Italy
    [55.7, 37.6, 12], // Moscow
    [40.7, -74.0, 18], // US East Coast
    [34.0, -118.2, 14], // US West Coast
    [35.7, 139.6, 15], // Tokyo / Honshu
    [31.2, 121.5, 16], // Shanghai / East China
    [39.9, 116.4, 15], // Beijing
    [30.0, 31.2, 12], // Cairo / Nile
    [-23.5, -46.6, 12], // Sao Paulo / Rio
    [-33.8, 151.2, 8], // Sydney
    [25.2, 55.3, 9], // Dubai / Gulf
  ];
  const nRand = seededRandom(99);
  cityClusters.forEach(([lat, lon, spread]) => {
    const [cx, cy] = latLonToCanvas(lat, lon, 512, 256);
    const g = nCtx.createRadialGradient(cx, cy, 0.5, cx, cy, spread);
    g.addColorStop(0, 'rgba(255, 208, 120, 0.9)');
    g.addColorStop(0.45, 'rgba(235, 165, 65, 0.42)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    nCtx.fillStyle = g;
    nCtx.beginPath();
    nCtx.arc(cx, cy, spread, 0, Math.PI * 2);
    nCtx.fill();
    for (let k = 0; k < 14; k++) {
      const dx = (nRand() - 0.5) * spread * 1.4;
      const dy = (nRand() - 0.5) * spread * 1.1;
      nCtx.fillStyle = 'rgba(255, 224, 160, 0.85)';
      nCtx.fillRect(cx + dx, cy + dy, 1.2, 1.2);
    }
  });

  return {
    albedo: configureTexture(albedoCanvas, anisotropy, true),
    clouds: configureTexture(cloudCanvas, anisotropy, true),
    nightLights: configureTexture(nightCanvas, anisotropy, true),
    bump: configureTexture(bumpCanvas, anisotropy, false),
  };
}

export function createMarsTextures(anisotropy: number, width = 1024, height = 512): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 256;
  const bCtx = b.getContext('2d')!;

  // Base Martian regolith noise
  const img = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const lat = 90 - (y / height) * 180;
    for (let x = 0; x < width; x++) {
      const n1 = fbm((x / width) * 8, (y / height) * 4, 4, 21);
      const n2 = fbm((x / width) * 20, (y / height) * 10, 3, 55);
      const idx = (y * width + x) * 4;
      // Rust ochre highlands vs dark basalt lowlands
      let r = 148 + n1 * 68 + n2 * 22;
      let g = 74 + n1 * 42 + n2 * 14;
      let bl = 46 + n1 * 24 + n2 * 10;

      // Northern lowlands darker slightly
      if (lat > 32) {
        const t = Math.min(1, (lat - 32) / 30);
        r -= t * 28;
        g -= t * 18;
        bl -= t * 10;
      }
      // Polar CO2 ice caps
      if (Math.abs(lat) > 79 + n1 * 4) {
        r = 228;
        g = 222;
        bl = 216;
      }
      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, bl));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Dark basalt features: Syrtis Major, Acidalia, Sinus Meridiani
  const darkFeatures: Array<[number, number, number, number, number]> = [
    [9, 67, 46, 58, 0.55], // Syrtis Major
    [48, -22, 82, 48, 0.42], // Acidalia Planitia
    [-15, 160, 75, 38, 0.36], // Mare Cimmerium
    [-18, -32, 68, 28, 0.48], // Margaritifer / Aurorae
  ];
  darkFeatures.forEach(([lat, lon, rx, ry, alpha]) => {
    const [cx, cy] = latLonToCanvas(lat, lon, width, height);
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(68, 36, 26, ${alpha})`);
    g.addColorStop(1, 'rgba(68, 36, 26, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Hellas Planitia basin (bright dusty ochre interior)
  const [hx, hy] = latLonToCanvas(-42.4, 70.5, width, height);
  const hg = ctx.createRadialGradient(hx, hy, 6, hx, hy, 68);
  hg.addColorStop(0, 'rgba(210, 148, 108, 0.65)');
  hg.addColorStop(0.75, 'rgba(180, 102, 68, 0.35)');
  hg.addColorStop(1, 'rgba(180, 102, 68, 0)');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(hx, hy, 68, 52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Valles Marineris equatorial rift canyon
  const [vx1, vy1] = latLonToCanvas(-11, -88, width, height);
  const [vx2, vy2] = latLonToCanvas(-15, -34, width, height);
  ctx.strokeStyle = 'rgba(58, 24, 16, 0.78)';
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(vx1, vy1);
  ctx.bezierCurveTo(vx1 + 45, vy1 - 6, vx2 - 42, vy2 + 8, vx2, vy2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(102, 42, 26, 0.55)';
  ctx.lineWidth = 12;
  ctx.stroke();

  // Olympus Mons caldera + shield
  const [ox, oy] = latLonToCanvas(18.65, -133.8, width, height);
  const og = ctx.createRadialGradient(ox, oy, 2, ox, oy, 28);
  og.addColorStop(0, 'rgba(110, 56, 36, 0.85)');
  og.addColorStop(0.4, 'rgba(210, 132, 92, 0.5)');
  og.addColorStop(1, 'rgba(210, 132, 92, 0)');
  ctx.fillStyle = og;
  ctx.beginPath();
  ctx.arc(ox, oy, 28, 0, Math.PI * 2);
  ctx.fill();

  // Scattered realistic craters
  const rand = seededRandom(303);
  bCtx.fillStyle = '#7A7A7A';
  bCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 240; i++) {
    const cx = rand() * width;
    const cy = (0.15 + rand() * 0.7) * height;
    const cr = 1.5 + rand() * rand() * 14;
    ctx.strokeStyle = 'rgba(224, 152, 112, 0.16)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(72, 34, 22, 0.18)';
    ctx.beginPath();
    ctx.arc(cx, cy, cr * 0.75, 0, Math.PI * 2);
    ctx.fill();

    // bump crater
    bCtx.strokeStyle = 'rgba(210,210,210,0.45)';
    bCtx.lineWidth = 1;
    bCtx.beginPath();
    bCtx.arc(cx / 2, cy / 2, cr / 2, 0, Math.PI * 2);
    bCtx.stroke();
    bCtx.fillStyle = 'rgba(55,55,55,0.45)';
    bCtx.beginPath();
    bCtx.arc(cx / 2, cy / 2, cr * 0.35, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Olympus Mons bump peak
  bCtx.fillStyle = '#FFFFFF';
  const [obx, oby] = latLonToCanvas(18.65, -133.8, 512, 256);
  const obg = bCtx.createRadialGradient(obx, oby, 1, obx, oby, 16);
  obg.addColorStop(0, '#FFFFFF');
  obg.addColorStop(1, 'rgba(122,122,122,0)');
  bCtx.fillStyle = obg;
  bCtx.beginPath();
  bCtx.arc(obx, oby, 16, 0, Math.PI * 2);
  bCtx.fill();

  return {
    albedo: configureTexture(c, anisotropy, true),
    bump: configureTexture(b, anisotropy, false),
  };
}

export function createPlanetTexture(
  id: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(id.split('').reduce((a, ch) => a + ch.charCodeAt(0) * 17, 11));

  if (id === 'sun') {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const n = fbm((x / w) * 14, (y / h) * 7, 4, 108);
        const fine = valueNoise((x / w) * 40, (y / h) * 20, 12);
        const t = Math.min(1, n * 0.72 + fine * 0.28);
        const idx = (y * w + x) * 4;
        img.data[idx] = Math.floor(215 + t * 40);
        img.data[idx + 1] = Math.floor(110 + t * 135);
        img.data[idx + 2] = Math.floor(18 + Math.pow(t, 2.2) * 170);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Subtle sunspots
    for (let i = 0; i < 10; i++) {
      const x = rand() * w;
      const y = (0.28 + rand() * 0.44) * h;
      const r = 3 + rand() * 7;
      const g = ctx.createRadialGradient(x, y, 0.5, x, y, r);
      g.addColorStop(0, 'rgba(92, 32, 8, 0.8)');
      g.addColorStop(1, 'rgba(92, 32, 8, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return configureTexture(canvas, anisotropy, true);
  }

  if (id === 'jupiter') {
    const bands = [
      '#7E6A56', '#C8A582', '#A66F4B', '#E3CEB4', '#B98762',
      '#7D583F', '#D8C0A2', '#A16847', '#E6D6C1', '#BA8660', '#96765C',
    ];
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    bands.forEach((col, i) => grad.addColorStop(i / (bands.length - 1), col));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Turbulent horizontal zonal swirls
    for (let y = 0; y < h; y += 2) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,244,225,0.08)' : 'rgba(65,35,20,0.09)';
      ctx.fillRect(0, y, w, 1.5 + rand() * 2.5);
    }
    // Great Red Spot
    const grsX = w * 0.62;
    const grsY = h * 0.64;
    const spot = ctx.createRadialGradient(grsX, grsY, 2, grsX, grsY, 26);
    spot.addColorStop(0, 'rgba(182, 74, 48, 0.95)');
    spot.addColorStop(0.55, 'rgba(202, 108, 68, 0.78)');
    spot.addColorStop(1, 'rgba(202, 108, 68, 0)');
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.ellipse(grsX, grsY, 28, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    return configureTexture(canvas, anisotropy, true);
  }

  if (id === 'saturn') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#9E9072');
    grad.addColorStop(0.18, '#D8C298');
    grad.addColorStop(0.35, '#C4AA7B');
    grad.addColorStop(0.5, '#E9D9B5');
    grad.addColorStop(0.65, '#CEB588');
    grad.addColorStop(0.84, '#B99F76');
    grad.addColorStop(1, '#8D8067');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,235,0.06)' : 'rgba(90,72,48,0.06)';
      ctx.fillRect(0, y, w, 1.5);
    }
    return configureTexture(canvas, anisotropy, true);
  }

  if (id === 'venus') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#C7A670');
    grad.addColorStop(0.3, '#E8CFA0');
    grad.addColorStop(0.5, '#F0DCA8');
    grad.addColorStop(0.75, '#D8B77C');
    grad.addColorStop(1, '#B8945E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,248,224,0.12)' : 'rgba(130,90,45,0.1)';
      ctx.beginPath();
      ctx.ellipse(rand() * w, rand() * h, 40 + rand() * 80, 6 + rand() * 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return configureTexture(canvas, anisotropy, true);
  }

  if (id === 'uranus') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#9AD7E2');
    grad.addColorStop(0.5, '#78C2CF');
    grad.addColorStop(1, '#93D2DD');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) {
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, y, w, 2);
    }
    return configureTexture(canvas, anisotropy, true);
  }

  if (id === 'neptune') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#274FA8');
    grad.addColorStop(0.32, '#3566CE');
    grad.addColorStop(0.55, '#2A55B8');
    grad.addColorStop(0.8, '#3B72DC');
    grad.addColorStop(1, '#21428F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // High-altitude methane cirrus streaks
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(180, 215, 255, 0.22)';
      ctx.beginPath();
      ctx.ellipse(rand() * w, rand() * h, 28 + rand() * 55, 2 + rand() * 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Great Dark Spot
    const gx = w * 0.38;
    const gy = h * 0.58;
    const gds = ctx.createRadialGradient(gx, gy, 2, gx, gy, 22);
    gds.addColorStop(0, 'rgba(16, 36, 98, 0.85)');
    gds.addColorStop(1, 'rgba(16, 36, 98, 0)');
    ctx.fillStyle = gds;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    return configureTexture(canvas, anisotropy, true);
  }

  // Rocky / cratered worlds: Mercury, Moon, Pluto, Ceres, Io, Europa, Ganymede, Titan
  const basePalette: Record<string, [string, string, string]> = {
    mercury: ['#8B857E', '#6B6660', '#B3ACA2'],
    moon: ['#A8A9AD', '#585A60', '#D4D5DA'],
    ceres: ['#7A7773', '#565450', '#ABA8A2'],
    pluto: ['#A78E7B', '#6E5649', '#E0D4C8'],
    europa: ['#CFC4B3', '#8E6248', '#EFE9DF'],
    io: ['#D8BE56', '#8E5824', '#F4EA96'],
    ganymede: ['#8E877F', '#5E5952', '#C2BBB2'],
    titan: ['#C99242', '#A8742E', '#E3B469'],
  };
  const [mid, dark, light] = basePalette[id] || ['#999', '#666', '#CCC'];
  ctx.fillStyle = mid;
  ctx.fillRect(0, 0, w, h);

  // Dark basalt / mare patches
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = dark;
    ctx.globalAlpha = id === 'moon' ? 0.36 : 0.22;
    ctx.beginPath();
    ctx.ellipse(rand() * w, rand() * h, 14 + rand() * 44, 10 + rand() * 28, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Tombaugh Regio heart on Pluto
  if (id === 'pluto') {
    ctx.fillStyle = 'rgba(232, 224, 212, 0.85)';
    ctx.beginPath();
    ctx.ellipse(w * 0.52, h * 0.52, 42, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Europa ice lineae fractures
  if (id === 'europa') {
    ctx.strokeStyle = 'rgba(130, 82, 52, 0.45)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 35; i++) {
      ctx.beginPath();
      ctx.moveTo(rand() * w, rand() * h);
      ctx.lineTo(rand() * w, rand() * h);
      ctx.stroke();
    }
  } else if (id !== 'titan') {
    // Impact craters
    const count = id === 'mercury' || id === 'moon' ? 210 : 90;
    for (let i = 0; i < count; i++) {
      const cx = rand() * w;
      const cy = rand() * h;
      const r = 1.2 + rand() * rand() * 14;
      ctx.fillStyle = dark;
      ctx.globalAlpha = 0.26;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.9;
      ctx.globalAlpha = 0.32;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  return configureTexture(canvas, anisotropy, true);
}

/** Ring radial texture with authentic Cassini Division & Encke Gap */
export function createRingTexture(anisotropy: number, isUranus = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(isUranus ? 88 : 44);

  for (let x = 0; x < 512; x++) {
    const t = x / 512; // 0 = inner edge, 1 = outer edge
    let alpha = 0;
    if (isUranus) {
      alpha = (Math.sin(t * 90) > 0.72 ? 0.32 : 0.05) * (t > 0.1 && t < 0.95 ? 1 : 0);
      ctx.fillStyle = `rgba(170, 224, 236, ${alpha.toFixed(3)})`;
    } else {
      if (t < 0.12) alpha = t * 1.4; // C ring faint
      else if (t < 0.56) alpha = 0.62 + Math.sin(t * 140) * 0.18; // B ring bright dense
      else if (t < 0.64) alpha = 0.06; // Cassini Division gap!
      else if (t < 0.88) alpha = 0.45 + Math.cos(t * 110) * 0.12; // A ring
      else if (t < 0.90) alpha = 0.05; // Encke gap
      else if (t < 0.95) alpha = 0.25;
      else alpha = 0;
      const shade = 195 + Math.floor((rand() - 0.5) * 35);
      ctx.fillStyle = `rgba(${shade}, ${shade - 18}, ${shade - 52}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
    }
    ctx.fillRect(x, 0, 1, 16);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(anisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

/** Optional live CORS-friendly satellite texture loader with graceful fallback */
export function loadExternalTexture(url: string, anisotropy: number): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(anisotropy, 8);
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(err),
    );
  });
}

/**
 * Stitches a real public equirectangular-compatible zoom=2 XYZ tile mosaic
 * (e.g., Esri World Imagery) on an offscreen canvas with CORS check.
 * Falls back cleanly if offline or blocked.
 */
export async function fetchEsriEarthMosaic(anisotropy: number): Promise<THREE.CanvasTexture> {
  const z = 2; // 4x4 tiles = 1024x1024 Web Mercator mosaic
  const cols = 4;
  const rows = 4;
  const tileSize = 256;
  const mercCanvas = document.createElement('canvas');
  mercCanvas.width = cols * tileSize;
  mercCanvas.height = rows * tileSize;
  const mCtx = mercCanvas.getContext('2d')!;

  const loads: Promise<void>[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
      loads.push(
        new Promise((res, rej) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            mCtx.drawImage(img, x * tileSize, y * tileSize, tileSize, tileSize);
            res();
          };
          img.onerror = () => rej(new Error('Tile blocked or unavailable'));
          img.src = url;
        }),
      );
    }
  }
  await Promise.all(loads);

  // Reproject Web Mercator mosaic to equirectangular so UV lat/lon coordinates stay exact!
  const outW = 1024;
  const outH = 512;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d')!;
  const srcData = mCtx.getImageData(0, 0, mercCanvas.width, mercCanvas.height);
  const dstData = outCtx.createImageData(outW, outH);

  const maxMercLat = 85.05112878;
  for (let dy = 0; dy < outH; dy++) {
    const lat = 90 - (dy / outH) * 180;
    const clampedLat = Math.max(-maxMercLat, Math.min(maxMercLat, lat));
    const latRad = (clampedLat * Math.PI) / 180;
    const mercYNorm = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2;
    const sy = Math.max(0, Math.min(mercCanvas.height - 1, Math.floor(mercYNorm * (mercCanvas.height - 1))));
    for (let dx = 0; dx < outW; dx++) {
      const sx = Math.floor((dx / outW) * (mercCanvas.width - 1));
      const sIdx = (sy * mercCanvas.width + sx) * 4;
      const dIdx = (dy * outW + dx) * 4;
      dstData.data[dIdx] = srcData.data[sIdx];
      dstData.data[dIdx + 1] = srcData.data[sIdx + 1];
      dstData.data[dIdx + 2] = srcData.data[sIdx + 2];
      dstData.data[dIdx + 3] = 255;
    }
  }
  outCtx.putImageData(dstData, 0, 0);
  return configureTexture(outCanvas, anisotropy, true);
}

/** Soft radial glow sprite texture for stars & galaxy cores */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.5, 'rgba(200,220,255,0.22)');
  g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
