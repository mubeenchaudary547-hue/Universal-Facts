/**
 * Rigorous Astrophysics & Relativistic Calculation Engine
 * All constants follow CODATA 2018 / IAU 2015 nominal values.
 */

export const CONSTANTS = {
  G: 6.67430e-11, // m^3 kg^-1 s^-2
  c: 299792458, // m s^-1 (exact)
  AU: 149597870700, // m (exact IAU 2012)
  LY: 9.4607304725808e15, // m (exact Julian light-year)
  PC: 3.0856775814913673e16, // m (parsec)
  M_SUN: 1.98847e30, // kg
  R_SUN: 6.957e8, // m (IAU nominal solar radius)
  M_EARTH: 5.97217e24, // kg
  R_EARTH: 6.371e6, // m (mean volumetric Earth radius)
  M_MARS: 6.4171e23, // kg
  R_MARS: 3.3895e6, // m
  YEAR_SECONDS: 365.25 * 86400, // Julian year
} as const;

export interface CalculationResult {
  title: string;
  formula: string;
  substituted: string;
  value: number;
  unit: string;
  formatted: string;
  secondary?: string;
  assumption: string;
  valid: boolean;
  error?: string;
}

export function formatSci(val: number, decimals = 4): string {
  if (!Number.isFinite(val)) return 'Undefined';
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs >= 1e5 || abs < 1e-3) {
    return val.toExponential(decimals);
  }
  return val.toLocaleString('en-US', { maximumFractionDigits: decimals });
}

/** Newton's Law of Universal Gravitation: F = G * m1 * m2 / r^2 */
export function calcUniversalGravitation(m1Kg: number, m2Kg: number, rMeters: number): CalculationResult {
  if (rMeters <= 0 || m1Kg < 0 || m2Kg < 0) {
    return {
      title: 'Gravitational Force',
      formula: 'F = G · (m₁ · m₂) / r²',
      substituted: 'Invalid input (require r > 0 and non-negative masses)',
      value: NaN,
      unit: 'N',
      formatted: 'Invalid',
      assumption: 'Two-body Newtonian point-mass approximation (valid for v ≪ c and r ≫ rₛ).',
      valid: false,
      error: 'Distance r must be greater than zero and masses cannot be negative.',
    };
  }
  const F = (CONSTANTS.G * m1Kg * m2Kg) / (rMeters * rMeters);
  return {
    title: 'Gravitational Force',
    formula: 'F = G · (m₁ · m₂) / r²',
    substituted: `F = (${CONSTANTS.G.toExponential(4)}) · (${formatSci(m1Kg, 3)} · ${formatSci(m2Kg, 3)}) / (${formatSci(rMeters, 3)})²`,
    value: F,
    unit: 'N',
    formatted: `${formatSci(F, 4)} N`,
    secondary: `Equivalent weight on Earth surface: ${formatSci(F / 9.80665, 3)} kgf`,
    assumption: 'Two-body Newtonian gravity for spherically symmetric or point masses.',
    valid: true,
  };
}

/** Kepler's Third Law: T = 2π √(a³ / (G · M)) */
export function calcKeplerPeriod(semiMajorAxisMeters: number, centralMassKg: number): CalculationResult {
  if (semiMajorAxisMeters <= 0 || centralMassKg <= 0) {
    return {
      title: 'Orbital Period (Kepler III)',
      formula: 'T = 2π · √(a³ / (G · M))',
      substituted: 'Require a > 0 and M > 0',
      value: NaN,
      unit: 'days',
      formatted: 'Invalid',
      assumption: 'Negligible orbiting body mass (m ≪ M) in a closed elliptical orbit.',
      valid: false,
      error: 'Semi-major axis and central mass must be positive.',
    };
  }
  const Tsec = 2 * Math.PI * Math.sqrt(Math.pow(semiMajorAxisMeters, 3) / (CONSTANTS.G * centralMassKg));
  const Tdays = Tsec / 86400;
  const Tyears = Tsec / CONSTANTS.YEAR_SECONDS;
  return {
    title: 'Orbital Period (Kepler III)',
    formula: 'T = 2π · √(a³ / (G · M))',
    substituted: `T = 2π · √((${formatSci(semiMajorAxisMeters, 3)})³ / (${CONSTANTS.G.toExponential(3)} · ${formatSci(centralMassKg, 3)}))`,
    value: Tdays,
    unit: 'days',
    formatted: Tyears >= 1.5 ? `${formatSci(Tyears, 4)} Julian years` : `${formatSci(Tdays, 4)} days`,
    secondary: `${formatSci(Tsec, 4)} s · ${formatSci(Tdays, 3)} d · ${formatSci(Tyears, 5)} yr`,
    assumption: 'Two-body Keplerian orbit assuming orbiting mass m ≪ central mass M.',
    valid: true,
  };
}

/** Circular Orbital Velocity: v_o = √(G · M / r) */
export function calcOrbitalVelocity(centralMassKg: number, radiusMeters: number): CalculationResult {
  if (centralMassKg <= 0 || radiusMeters <= 0) {
    return {
      title: 'Circular Orbital Velocity',
      formula: 'v₀ = √(G · M / r)',
      substituted: 'Require M > 0 and r > 0',
      value: NaN,
      unit: 'm/s',
      formatted: 'Invalid',
      assumption: 'Circular Newtonian orbit around a spherically symmetric central mass.',
      valid: false,
      error: 'Central mass and orbital radius must be positive.',
    };
  }
  const v = Math.sqrt((CONSTANTS.G * centralMassKg) / radiusMeters);
  return {
    title: 'Circular Orbital Velocity',
    formula: 'v₀ = √(G · M / r)',
    substituted: `v₀ = √((${CONSTANTS.G.toExponential(3)} · ${formatSci(centralMassKg, 3)}) / ${formatSci(radiusMeters, 3)})`,
    value: v,
    unit: 'm/s',
    formatted: `${formatSci(v / 1000, 4)} km/s`,
    secondary: `${formatSci(v, 2)} m/s · ${(v / CONSTANTS.c * 100).toExponential(3)}% of c`,
    assumption: 'Newtonian circular orbit (valid when r ≫ Schwarzschild radius rₛ).',
    valid: true,
  };
}

/** Escape Velocity: v_e = √(2 · G · M / r) */
export function calcEscapeVelocity(massKg: number, radiusMeters: number): CalculationResult {
  if (massKg <= 0 || radiusMeters <= 0) {
    return {
      title: 'Escape Velocity',
      formula: 'vₑ = √(2 · G · M / r)',
      substituted: 'Require M > 0 and r > 0',
      value: NaN,
      unit: 'm/s',
      formatted: 'Invalid',
      assumption: 'Ballistic escape from a non-rotating spherical body ignoring atmospheric drag.',
      valid: false,
      error: 'Mass and radius must be positive.',
    };
  }
  const v = Math.sqrt((2 * CONSTANTS.G * massKg) / radiusMeters);
  const ratioC = v / CONSTANTS.c;
  return {
    title: 'Escape Velocity',
    formula: 'vₑ = √(2 · G · M / r)',
    substituted: `vₑ = √(2 · ${CONSTANTS.G.toExponential(3)} · ${formatSci(massKg, 3)} / ${formatSci(radiusMeters, 3)})`,
    value: v,
    unit: 'm/s',
    formatted: `${formatSci(v / 1000, 4)} km/s`,
    secondary: ratioC >= 1 ? 'Exceeds c — inside event horizon (black hole regime)' : `${(ratioC * 100).toExponential(3)}% of c`,
    assumption: 'Newtonian escape ignoring drag and rotation; when vₑ ≥ c, general relativity applies.',
    valid: true,
  };
}

/** Surface Gravitational Acceleration: g = G · M / r² */
export function calcSurfaceGravity(massKg: number, radiusMeters: number): CalculationResult {
  if (massKg <= 0 || radiusMeters <= 0) {
    return {
      title: 'Gravitational Acceleration',
      formula: 'g = G · M / r²',
      substituted: 'Require M > 0 and r > 0',
      value: NaN,
      unit: 'm/s²',
      formatted: 'Invalid',
      assumption: 'Non-rotating spherically symmetric mass distribution.',
      valid: false,
      error: 'Mass and radius must be positive.',
    };
  }
  const g = (CONSTANTS.G * massKg) / (radiusMeters * radiusMeters);
  return {
    title: 'Gravitational Acceleration',
    formula: 'g = G · M / r²',
    substituted: `g = (${CONSTANTS.G.toExponential(3)} · ${formatSci(massKg, 3)}) / (${formatSci(radiusMeters, 3)})²`,
    value: g,
    unit: 'm/s²',
    formatted: `${formatSci(g, 4)} m/s²`,
    secondary: `${formatSci(g / 9.80665, 4)} g⊕ (Earth gravities)`,
    assumption: 'Excludes centrifugal reduction from planetary rotation and oblateness.',
    valid: true,
  };
}

/** Schwarzschild Radius: r_s = 2 G M / c² */
export function calcSchwarzschildRadius(solarMasses: number): CalculationResult {
  if (solarMasses <= 0) {
    return {
      title: 'Schwarzschild Radius',
      formula: 'rₛ = 2GM / c²',
      substituted: 'Require M > 0',
      value: NaN,
      unit: 'm',
      formatted: 'Invalid',
      assumption: 'Non-rotating, uncharged (Schwarzschild) black hole in vacuum.',
      valid: false,
      error: 'Mass must be greater than zero solar masses.',
    };
  }
  const massKg = solarMasses * CONSTANTS.M_SUN;
  const rs = (2 * CONSTANTS.G * massKg) / (CONSTANTS.c * CONSTANTS.c);
  const photonSphere = 1.5 * rs;
  const isco = 3 * rs;
  return {
    title: 'Schwarzschild Radius',
    formula: 'rₛ = 2GM / c²',
    substituted: `rₛ = (2 · ${CONSTANTS.G.toExponential(3)} · ${formatSci(massKg, 3)}) / (${CONSTANTS.c.toExponential(3)})²`,
    value: rs,
    unit: 'm',
    formatted: rs > CONSTANTS.AU ? `${formatSci(rs / CONSTANTS.AU, 4)} AU` : `${formatSci(rs / 1000, 4)} km`,
    secondary: `Photon sphere: ${formatSci(photonSphere / 1000, 2)} km · ISCO: ${formatSci(isco / 1000, 2)} km`,
    assumption: 'Non-rotating Schwarzschild metric. Spinning Kerr black holes (like Gargantua) have a smaller horizon and closer ISCO.',
    valid: true,
  };
}

/** Gravitational Time Dilation (Schwarzschild): t_0 / t_f = √(1 - r_s / r) */
export function calcGravitationalTimeDilation(solarMasses: number, radiusInRs: number): {
  result: CalculationResult;
  factor: number; // proper time / coordinate time
  inverseFactor: number; // coordinate time / proper time
  rsKm: number;
  radiusKm: number;
} {
  const massKg = Math.max(solarMasses, 1e-12) * CONSTANTS.M_SUN;
  const rs = (2 * CONSTANTS.G * massKg) / (CONSTANTS.c * CONSTANTS.c);
  const rsKm = rs / 1000;
  const radiusKm = rsKm * radiusInRs;

  if (solarMasses <= 0 || radiusInRs <= 1.0) {
    return {
      result: {
        title: 'Gravitational Time Dilation',
        formula: 'dτ / dt = √(1 − rₛ / r)',
        substituted: `r/rₛ = ${radiusInRs.toFixed(4)} ≤ 1 (at or inside event horizon)`,
        value: 0,
        unit: 'ratio',
        formatted: 'Horizon reached (dτ/dt → 0)',
        secondary: 'Coordinate time diverges relative to a static observer at r → rₛ.',
        assumption: 'Static observer in Schwarzschild spacetime outside rₛ.',
        valid: false,
        error: 'Observer radius r must exceed the Schwarzschild radius rₛ.',
      },
      factor: 0,
      inverseFactor: Infinity,
      rsKm,
      radiusKm,
    };
  }

  const ratio = 1 / radiusInRs;
  const factor = Math.sqrt(1 - ratio);
  const inverseFactor = 1 / factor;
  const hoursPerObserverHour = inverseFactor;

  return {
    result: {
      title: 'Gravitational Time Dilation',
      formula: 'dτ / dt = √(1 − rₛ / r)',
      substituted: `dτ / dt = √(1 − 1 / ${radiusInRs.toFixed(6)}) = ${factor.toFixed(6)}`,
      value: factor,
      unit: 's/s',
      formatted: `1 s local = ${formatSci(inverseFactor, 4)} s far away`,
      secondary: `1 local hour = ${hoursPerObserverHour > 8760 ? `${formatSci(hoursPerObserverHour / 8760, 3)} Earth yr` : `${formatSci(hoursPerObserverHour, 4)} distant hr`}`,
      assumption: 'Static observer in a non-rotating Schwarzschild metric. Extremal Kerr spin (a/M → 1) can produce Miller-planet-scale dilation near the ISCO.',
      valid: true,
    },
    factor,
    inverseFactor,
    rsKm,
    radiusKm,
  };
}

/** Special-Relativistic Time Dilation: γ = 1 / √(1 - β²) */
export function calcSpecialRelativityDilation(beta: number): {
  result: CalculationResult;
  gamma: number;
  properRate: number;
} {
  if (beta < 0 || beta >= 1) {
    return {
      result: {
        title: 'Special-Relativistic Time Dilation',
        formula: 'γ = 1 / √(1 − (v/c)²)',
        substituted: `β = v/c = ${beta.toFixed(5)} (must satisfy 0 ≤ β < 1)`,
        value: NaN,
        unit: 'γ',
        formatted: 'Undefined for v ≥ c',
        assumption: 'Inertial flat spacetime (Minkowski metric) for massive observers.',
        valid: false,
        error: 'Velocity fraction v/c must be between 0 and strictly less than 1.',
      },
      gamma: Infinity,
      properRate: 0,
    };
  }
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  const vKms = (beta * CONSTANTS.c) / 1000;
  return {
    result: {
      title: 'Special-Relativistic Time Dilation',
      formula: 'γ = 1 / √(1 − (v/c)²)',
      substituted: `γ = 1 / √(1 − (${beta.toFixed(5)})²)`,
      value: gamma,
      unit: '×',
      formatted: `γ = ${formatSci(gamma, 5)}`,
      secondary: `v = ${formatSci(vKms, 2)} km/s · 1 ship hr = ${formatSci(gamma, 4)} Earth hr`,
      assumption: 'Constant-velocity inertial frame in flat Minkowski spacetime.',
      valid: true,
    },
    gamma,
    properRate: 1 / gamma,
  };
}

/** Distance & Astronomical Unit Converter */
export function convertDistance(value: number, fromUnit: 'km' | 'mi' | 'AU' | 'light_min' | 'ly' | 'pc') {
  const toMeters: Record<string, number> = {
    km: 1000,
    mi: 1609.344,
    AU: CONSTANTS.AU,
    light_min: CONSTANTS.c * 60,
    ly: CONSTANTS.LY,
    pc: CONSTANTS.PC,
  };
  const meters = value * toMeters[fromUnit];
  return {
    km: meters / 1000,
    mi: meters / 1609.344,
    AU: meters / CONSTANTS.AU,
    light_min: meters / (CONSTANTS.c * 60),
    ly: meters / CONSTANTS.LY,
    pc: meters / CONSTANTS.PC,
    lightTravelSec: meters / CONSTANTS.c,
  };
}

/** Solve Kepler's equation M = E - e sin(E) via Newton-Raphson */
export function solveKepler(meanAnomalyRad: number, eccentricity: number): number {
  let M = meanAnomalyRad % (2 * Math.PI);
  if (M < 0) M += 2 * Math.PI;
  let E = eccentricity > 0.8 ? Math.PI : M;
  for (let i = 0; i < 8; i++) {
    const f = E - eccentricity * Math.sin(E) - M;
    const fp = 1 - eccentricity * Math.cos(E);
    const delta = f / fp;
    E -= delta;
    if (Math.abs(delta) < 1e-7) break;
  }
  return E;
}

/** Calculate great-circle distance on a sphere (Earth or Mars) using Haversine formula */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number, radiusKm = 6371): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return radiusKm * c;
}

/** Compute real approximate UTC solar subpoint (lat, lon in degrees) for Earth day/night terminator */
export function getSolarSubpoint(date: Date = new Date()): { lat: number; lon: number } {
  const start = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const dayOfYear = (date.getTime() - start.getTime()) / 86400000 + 1;
  // Approximate solar declination in degrees
  const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  let lon = (12 - utcHours) * 15;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return { lat: decl, lon };
}
