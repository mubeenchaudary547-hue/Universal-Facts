import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { LabSubMode } from '../data/astronomicalData';
import { LabParams } from '../engine/UniverseEngine';
import { calcGravitationalTimeDilation, calcSchwarzschildRadius, calcSpecialRelativityDilation, formatSci } from '../engine/physics';

interface Props {
  subMode: LabSubMode;
  params: LabParams;
  tesseractVerts: number[][];
  onChangeSubMode: (sub: LabSubMode) => void;
  onChangeParams: (next: Partial<LabParams>) => void;
  onClose: () => void;
}

const LAB_SUBS: Array<{ id: LabSubMode; label: string }> = [
  { id: 'gargantua', label: 'Gargantua' },
  { id: 'wormhole', label: 'Wormhole' },
  { id: 'miller', label: "Miller's Planet" },
  { id: 'tesseract', label: '4D Tesseract' },
  { id: 'timedilation', label: 'Time Dilation' },
];

export const LabControls: React.FC<Props> = ({
  subMode,
  params,
  tesseractVerts,
  onChangeSubMode,
  onChangeParams,
  onClose,
}) => {
  const [millerRatio, setMillerRatio] = useState(61320); // Movie premise: 1 hr = 7 years (61,320 hr)
  const [clockRunning, setClockRunning] = useState(true);
  const [localSec, setLocalSec] = useState(0);
  const [beta, setBeta] = useState(0.8);

  useEffect(() => {
    if (!clockRunning) return;
    const id = window.setInterval(() => {
      setLocalSec((s) => s + 0.1);
    }, 100);
    return () => window.clearInterval(id);
  }, [clockRunning]);

  const bhRs = calcSchwarzschildRadius(params.bhMassSolar * 1e6);
  const gravDilation = calcGravitationalTimeDilation(params.gravityWellMass * 1e6, params.gravityWellRadiusRs);
  const srDilation = calcSpecialRelativityDilation(beta);

  const earthSecMiller = localSec * millerRatio;
  const earthYearsMiller = earthSecMiller / (365.25 * 86400);

  return (
    <aside className="obs-panel-elevated fixed right-4 top-16 bottom-20 z-30 w-[min(390px,calc(100vw-2rem))] rounded-lg flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/40 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Interstellar Science Lab</h2>
          <p className="text-xs text-slate-400">Relativistic & 4D spatial demonstrations</p>
        </div>
        <button onClick={onClose} aria-label="Close lab panel" className="p-1.5 text-slate-400 hover:text-slate-100 rounded">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sub-mode tabs */}
      <div className="flex flex-wrap gap-1 p-2 border-b border-slate-700/40 shrink-0 bg-slate-950/40">
        {LAB_SUBS.map((s) => (
          <button
            key={s.id}
            onClick={() => onChangeSubMode(s.id)}
            className={`px-2.5 py-1.5 text-xs rounded whitespace-nowrap transition-colors ${
              subMode === s.id
                ? 'bg-[#E5A93C] text-[#04060A] font-semibold'
                : 'text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto obs-scroll p-4 space-y-4">
        {subMode === 'gargantua' && (
          <div className="space-y-4">
            <div className="text-xs text-slate-400">
              Scientific visualization · Real-time ray-bent GLSL shader (not a photograph)
            </div>
            <SliderRow
              label="Mass scale"
              valueLabel={`${params.bhMassSolar} × 10⁶ M☉`}
              min={5}
              max={100}
              step={1}
              value={params.bhMassSolar}
              onChange={(v) => onChangeParams({ bhMassSolar: v })}
            />
            <SliderRow
              label="Kerr spin parameter (a/M)"
              valueLabel={params.bhSpin.toFixed(3)}
              min={0}
              max={0.998}
              step={0.01}
              value={params.bhSpin}
              onChange={(v) => onChangeParams({ bhSpin: v })}
            />
            <div className="flex gap-2">
              <ToggleBtn active={params.showDisk} label="Accretion disk" onClick={() => onChangeParams({ showDisk: !params.showDisk })} />
              <ToggleBtn active={params.showPhotonRays} label="Photon paths" onClick={() => onChangeParams({ showPhotonRays: !params.showPhotonRays })} />
            </div>
            <div className="pt-3 border-t border-slate-700/40 space-y-2 text-xs">
              <DataRow label="Schwarzschild radius rₛ" value={bhRs.formatted} />
              <DataRow label="Photon sphere (1.5 rₛ)" value={`${formatSci((bhRs.value * 1.5) / 1000, 3)} km`} />
              <DataRow label="Non-spinning ISCO (3 rₛ)" value={`${formatSci((bhRs.value * 3) / 1000, 3)} km`} />
              <p className="text-slate-400 leading-relaxed pt-1">
                Notice Doppler beaming on the approaching left limb of the accretion disk and the gravitationally lensed upper and lower Einstein arches bending light from behind the shadow.
              </p>
            </div>
          </div>
        )}

        {subMode === 'wormhole' && (
          <div className="space-y-4">
            <div className="text-xs text-slate-400">
              Theoretical concept · Morris–Thorne geometry (not experimentally discovered)
            </div>
            <SliderRow
              label="Throat radius"
              valueLabel={`${params.wormholeThroat.toFixed(2)} units`}
              min={0.6}
              max={2.2}
              step={0.05}
              value={params.wormholeThroat}
              onChange={(v) => onChangeParams({ wormholeThroat: v })}
            />
            <div className="flex gap-2">
              <ToggleBtn active={params.showFlammGrid} label="Flamm embedding" onClick={() => onChangeParams({ showFlammGrid: !params.showFlammGrid })} />
              <ToggleBtn
                active={params.wormholeSide === 'B'}
                label={params.wormholeSide === 'A' ? 'View Region A' : 'View Region B'}
                onClick={() => onChangeParams({ wormholeSide: params.wormholeSide === 'A' ? 'B' : 'A' })}
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed pt-2 border-t border-slate-700/40">
              Unlike a flat circular portal, a Morris–Thorne traversable wormhole appears as a 3D crystal sphere wrapping the entire sky of a distant region of spacetime. Keeping the throat open mathematically requires hypothetical exotic matter violating the null energy condition.
            </p>
          </div>
        )}

        {subMode === 'miller' && (
          <div className="space-y-4">
            <div className="text-xs text-slate-400">
              Hypothetical scenario · Separates film premise from Schwarzschild math
            </div>
            <SliderRow
              label="Tidal wave height"
              valueLabel={`${params.millerWaveHeight.toFixed(2)}×`}
              min={0.25}
              max={2.0}
              step={0.05}
              value={params.millerWaveHeight}
              onChange={(v) => onChangeParams({ millerWaveHeight: v })}
            />
            <SliderRow
              label="Time dilation factor"
              valueLabel={`${millerRatio.toLocaleString()}×`}
              min={100}
              max={61320}
              step={100}
              value={millerRatio}
              onChange={setMillerRatio}
            />
            <div className="p-3 rounded bg-slate-950/75 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Surface observer (Miller's Planet)</span>
                <span className="font-mono-tabular text-sm text-[#38BDF8]">{localSec.toFixed(1)} s</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Distant observer (Earth clock)</span>
                <span className="font-mono-tabular text-sm text-[#E5A93C]">
                  {earthYearsMiller >= 0.01 ? `${earthYearsMiller.toFixed(4)} yr` : `${earthSecMiller.toFixed(1)} s`}
                </span>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setClockRunning((r) => !r)}
                  className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-100 rounded"
                >
                  {clockRunning ? 'Pause Clocks' : 'Resume Clocks'}
                </button>
                <button
                  onClick={() => setLocalSec(0)}
                  className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 rounded"
                >
                  Reset
                </button>
              </div>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Film premise: 1 hour ≈ 7 Earth years (61,320× dilation). Physically, achieving that factor near a 10⁸ M☉ black hole requires an extreme Kerr spin parameter near a/M ≈ 0.99999999999998 so the planet orbits just outside the horizon inside a stable ISCO.
            </p>
          </div>
        )}

        {subMode === 'tesseract' && (
          <div className="space-y-3">
            <div className="text-xs text-slate-400">
              Mathematical projection · 4th spatial dimension (w) ≠ time (ct)
            </div>
            <div className="flex gap-2">
              <ToggleBtn
                active={params.tesseractAutoRotate}
                label={params.tesseractAutoRotate ? 'Auto-rotate On' : 'Auto-rotate Off'}
                onClick={() => onChangeParams({ tesseractAutoRotate: !params.tesseractAutoRotate })}
              />
              <button
                onClick={() => onChangeParams({ tesseractAngles: { xy: 0, xz: 0, xw: 0, yz: 0, yw: 0, zw: 0 } })}
                className="px-2.5 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded"
              >
                Zero Angles
              </button>
            </div>
            <SliderRow
              label="4D→3D Projection Distance"
              valueLabel={params.tesseractProjDist.toFixed(2)}
              min={2.4}
              max={5.5}
              step={0.1}
              value={params.tesseractProjDist}
              onChange={(v) => onChangeParams({ tesseractProjDist: v })}
            />
            {(['xy', 'xz', 'xw', 'yz', 'yw', 'zw'] as const).map((plane) => (
              <SliderRow
                key={plane}
                label={`Plane ${plane.toUpperCase()}`}
                valueLabel={`${((params.tesseractAngles[plane] * 180) / Math.PI).toFixed(0)}°`}
                min={-Math.PI}
                max={Math.PI}
                step={0.05}
                value={params.tesseractAngles[plane]}
                onChange={(v) =>
                  onChangeParams({
                    tesseractAngles: { ...params.tesseractAngles, [plane]: v },
                  })
                }
              />
            ))}
            <div className="pt-2 border-t border-slate-700/40">
              <div className="text-xs text-slate-300 mb-1.5">Projected 4D vertices (first 8 of 16)</div>
              <div className="font-mono-tabular text-[11px] text-slate-400 space-y-0.5 bg-slate-950/70 p-2 rounded">
                {tesseractVerts.slice(0, 8).map((v, idx) => (
                  <div key={idx}>
                    v{idx}: ({v[0].toFixed(2)}, {v[1].toFixed(2)}, {v[2].toFixed(2)}, {v[3].toFixed(2)})
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed mt-2">
                A tesseract has 16 vertices, 32 edges, 24 square faces, and 8 cubical cells. Rotating across the XW, YW, or ZW planes turns the cube “inside out” through the fourth spatial axis (w), distinct from the temporal axis of spacetime.
              </p>
            </div>
          </div>
        )}

        {subMode === 'timedilation' && (
          <div className="space-y-4">
            <div className="text-xs text-slate-400">
              Scientific model · Schwarzschild gravity well + Lorentz SR
            </div>
            <SliderRow
              label="Central mass depth"
              valueLabel={`${params.gravityWellMass} × 10⁶ M☉`}
              min={1}
              max={20}
              step={1}
              value={params.gravityWellMass}
              onChange={(v) => onChangeParams({ gravityWellMass: v })}
            />
            <SliderRow
              label="Probe radial position (r / rₛ)"
              valueLabel={`${params.gravityWellRadiusRs.toFixed(2)} rₛ`}
              min={1.02}
              max={10}
              step={0.05}
              value={params.gravityWellRadiusRs}
              onChange={(v) => onChangeParams({ gravityWellRadiusRs: v })}
            />
            <div className="p-3 rounded bg-slate-950/75 border border-slate-800 space-y-1.5 text-xs">
              <div className="text-slate-300 font-medium">Gravitational (Schwarzschild)</div>
              <DataRow label="Local clock rate (dτ/dt)" value={gravDilation.factor.toFixed(5)} />
              <DataRow label="1 hr local = far away" value={`${formatSci(gravDilation.inverseFactor, 3)} hr`} />
            </div>
            <SliderRow
              label="Relative velocity (β = v/c)"
              valueLabel={`${(beta * 100).toFixed(1)}% c`}
              min={0}
              max={0.995}
              step={0.005}
              value={beta}
              onChange={setBeta}
            />
            <div className="p-3 rounded bg-slate-950/75 border border-slate-800 space-y-1.5 text-xs">
              <div className="text-slate-300 font-medium">Special Relativity (Minkowski)</div>
              <DataRow label="Lorentz factor γ" value={srDilation.gamma.toFixed(4)} />
              <DataRow label="1 yr traveling = Earth" value={`${srDilation.gamma.toFixed(4)} yr`} />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

const SliderRow: React.FC<{
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, valueLabel, min, max, step, value, onChange }) => (
  <div>
    <div className="flex items-center justify-between text-xs mb-1.5">
      <span className="text-slate-300">{label}</span>
      <span className="font-mono-tabular text-[#E5A93C]">{valueLabel}</span>
    </div>
    <input
      type="range"
      className="obs-slider"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  </div>
);

const ToggleBtn: React.FC<{ active: boolean; label: string; onClick: () => void }> = ({ active, label, onClick }) => (
  <button
    onClick={onClick}
    className={`flex-1 px-2.5 py-1.5 text-xs rounded transition-colors ${
      active ? 'bg-[#38BDF8]/20 text-sky-200 border border-[#38BDF8]/60' : 'bg-slate-800/70 text-slate-300 border border-slate-700/50 hover:bg-slate-700/70'
    }`}
  >
    {label}
  </button>
);

const DataRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-slate-400">{label}</span>
    <span className="font-mono-tabular text-slate-100">{value}</span>
  </div>
);
