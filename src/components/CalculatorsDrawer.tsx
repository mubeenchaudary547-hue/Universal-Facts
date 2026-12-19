import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  CONSTANTS,
  calcEscapeVelocity,
  calcGravitationalTimeDilation,
  calcKeplerPeriod,
  calcOrbitalVelocity,
  calcSchwarzschildRadius,
  calcSpecialRelativityDilation,
  calcSurfaceGravity,
  calcUniversalGravitation,
  convertDistance,
  formatSci,
  CalculationResult,
} from '../engine/physics';

interface Props {
  onClose: () => void;
}

type CalcId =
  | 'gravity'
  | 'kepler'
  | 'orbital'
  | 'escape'
  | 'surface_g'
  | 'schwarzschild'
  | 'grav_dilation'
  | 'sr_dilation'
  | 'distance';

const CALC_TABS: Array<{ id: CalcId; label: string }> = [
  { id: 'gravity', label: 'Gravitation' },
  { id: 'kepler', label: 'Kepler III' },
  { id: 'orbital', label: 'Orbital Vel.' },
  { id: 'escape', label: 'Escape Vel.' },
  { id: 'surface_g', label: 'Surface g' },
  { id: 'schwarzschild', label: 'Schwarzschild' },
  { id: 'grav_dilation', label: 'Grav. Dilation' },
  { id: 'sr_dilation', label: 'Special Rel.' },
  { id: 'distance', label: 'Unit Convert' },
];

export const CalculatorsDrawer: React.FC<Props> = ({ onClose }) => {
  const [tab, setTab] = useState<CalcId>('schwarzschild');

  // Shared editable numeric inputs (with realistic Earth/Sun defaults)
  const [m1Exp, setM1Exp] = useState('5.972e24');
  const [m2Exp, setM2Exp] = useState('7.342e22');
  const [distKm, setDistKm] = useState('384400');

  const [semiMajorAU, setSemiMajorAU] = useState('1.0');
  const [centralSolar, setCentralSolar] = useState('1.0');

  const [bodyMassExp, setBodyMassExp] = useState('5.972e24');
  const [bodyRadiusKm, setBodyRadiusKm] = useState('6371');

  const [bhSolarMass, setBhSolarMass] = useState('4.297e6'); // Sagittarius A*
  const [obsRadiusRs, setObsRadiusRs] = useState('1.5');
  const [betaStr, setBetaStr] = useState('0.85');

  const [convVal, setConvVal] = useState('4.2465');
  const [convUnit, setConvUnit] = useState<'km' | 'mi' | 'AU' | 'light_min' | 'ly' | 'pc'>('ly');

  const result: CalculationResult | null = useMemo(() => {
    const parseNum = (s: string) => Number(s.trim());
    if (tab === 'gravity') return calcUniversalGravitation(parseNum(m1Exp), parseNum(m2Exp), parseNum(distKm) * 1000);
    if (tab === 'kepler') return calcKeplerPeriod(parseNum(semiMajorAU) * CONSTANTS.AU, parseNum(centralSolar) * CONSTANTS.M_SUN);
    if (tab === 'orbital') return calcOrbitalVelocity(parseNum(bodyMassExp), parseNum(bodyRadiusKm) * 1000);
    if (tab === 'escape') return calcEscapeVelocity(parseNum(bodyMassExp), parseNum(bodyRadiusKm) * 1000);
    if (tab === 'surface_g') return calcSurfaceGravity(parseNum(bodyMassExp), parseNum(bodyRadiusKm) * 1000);
    if (tab === 'schwarzschild') return calcSchwarzschildRadius(parseNum(bhSolarMass));
    if (tab === 'grav_dilation') return calcGravitationalTimeDilation(parseNum(bhSolarMass), parseNum(obsRadiusRs)).result;
    if (tab === 'sr_dilation') return calcSpecialRelativityDilation(parseNum(betaStr)).result;
    return null;
  }, [tab, m1Exp, m2Exp, distKm, semiMajorAU, centralSolar, bodyMassExp, bodyRadiusKm, bhSolarMass, obsRadiusRs, betaStr]);

  const conversion = useMemo(() => {
    const v = Number(convVal);
    if (!Number.isFinite(v) || v < 0) return null;
    return convertDistance(v, convUnit);
  }, [convVal, convUnit]);

  return (
    <aside className="obs-panel-elevated fixed right-4 top-16 bottom-20 z-30 w-[min(410px,calc(100vw-2rem))] rounded-lg flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/40 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Physics Calculation Engine</h2>
          <p className="text-xs text-slate-400">CODATA 2018 · IAU 2015 constants</p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close calculators"
          className="p-1.5 text-slate-400 hover:text-slate-100 rounded transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Category tabs */}
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-slate-700/40 shrink-0 bg-slate-950/40">
        {CALC_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-2 py-1.5 text-xs rounded transition-colors whitespace-nowrap truncate ${
              tab === t.id
                ? 'bg-[#E5A93C] text-[#04060A] font-semibold'
                : 'text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto obs-scroll p-4 space-y-4">
        {tab === 'gravity' && (
          <div className="space-y-3">
            <Field label="Mass m₁ (kg)" value={m1Exp} onChange={setM1Exp} hint="Earth: 5.972e24 · Sun: 1.988e30" />
            <Field label="Mass m₂ (kg)" value={m2Exp} onChange={setM2Exp} hint="Moon: 7.342e22 · Mars: 6.417e23" />
            <Field label="Separation r (km)" value={distKm} onChange={setDistKm} hint="Earth–Moon: 384400" />
          </div>
        )}

        {tab === 'kepler' && (
          <div className="space-y-3">
            <Field label="Semi-major axis a (AU)" value={semiMajorAU} onChange={setSemiMajorAU} hint="Mars: 1.524 · Jupiter: 5.204" />
            <Field label="Central mass M (Solar masses M☉)" value={centralSolar} onChange={setCentralSolar} hint="Sun: 1.0" />
          </div>
        )}

        {(tab === 'orbital' || tab === 'escape' || tab === 'surface_g') && (
          <div className="space-y-3">
            <Field label="Central body mass M (kg)" value={bodyMassExp} onChange={setBodyMassExp} hint="Earth: 5.972e24 · Mars: 6.417e23" />
            <Field label="Radius r (km)" value={bodyRadiusKm} onChange={setBodyRadiusKm} hint="Earth surface: 6371 · ISS: 6779" />
            <div className="flex flex-wrap gap-1.5 pt-1">
              <PresetBtn label="Earth" onClick={() => { setBodyMassExp('5.972e24'); setBodyRadiusKm('6371'); }} />
              <PresetBtn label="ISS Orbit" onClick={() => { setBodyMassExp('5.972e24'); setBodyRadiusKm('6779'); }} />
              <PresetBtn label="Mars" onClick={() => { setBodyMassExp('6.417e23'); setBodyRadiusKm('3389.5'); }} />
              <PresetBtn label="Jupiter" onClick={() => { setBodyMassExp('1.898e27'); setBodyRadiusKm('69911'); }} />
              <PresetBtn label="Sun" onClick={() => { setBodyMassExp('1.9885e30'); setBodyRadiusKm('695700'); }} />
            </div>
          </div>
        )}

        {tab === 'schwarzschild' && (
          <div className="space-y-3">
            <Field label="Black hole mass M (M☉)" value={bhSolarMass} onChange={setBhSolarMass} hint="Sgr A*: 4.297e6 · M87*: 6.5e9" />
            <div className="flex flex-wrap gap-1.5">
              <PresetBtn label="10 M☉" onClick={() => setBhSolarMass('10')} />
              <PresetBtn label="Sgr A*" onClick={() => setBhSolarMass('4.297e6')} />
              <PresetBtn label="Gargantua (~1e8)" onClick={() => setBhSolarMass('1e8')} />
              <PresetBtn label="M87*" onClick={() => setBhSolarMass('6.5e9')} />
            </div>
          </div>
        )}

        {tab === 'grav_dilation' && (
          <div className="space-y-3">
            <Field label="Central mass M (M☉)" value={bhSolarMass} onChange={setBhSolarMass} />
            <Field label="Observer radius (multiples of rₛ)" value={obsRadiusRs} onChange={setObsRadiusRs} hint="Must be > 1.0 (photon sphere at 1.5)" />
            <div className="flex flex-wrap gap-1.5">
              <PresetBtn label="r = 1.001 rₛ" onClick={() => setObsRadiusRs('1.001')} />
              <PresetBtn label="r = 1.5 rₛ" onClick={() => setObsRadiusRs('1.5')} />
              <PresetBtn label="r = 3 rₛ (ISCO)" onClick={() => setObsRadiusRs('3')} />
              <PresetBtn label="r = 10 rₛ" onClick={() => setObsRadiusRs('10')} />
            </div>
          </div>
        )}

        {tab === 'sr_dilation' && (
          <div className="space-y-3">
            <Field label="Relative velocity fraction β = v / c" value={betaStr} onChange={setBetaStr} hint="Range: 0 to < 1" />
            <div className="flex flex-wrap gap-1.5">
              <PresetBtn label="0.1c" onClick={() => setBetaStr('0.1')} />
              <PresetBtn label="0.5c" onClick={() => setBetaStr('0.5')} />
              <PresetBtn label="0.85c" onClick={() => setBetaStr('0.85')} />
              <PresetBtn label="0.99c" onClick={() => setBetaStr('0.99')} />
              <PresetBtn label="0.9999c" onClick={() => setBetaStr('0.9999')} />
            </div>
          </div>
        )}

        {tab === 'distance' && (
          <div className="space-y-3">
            <Field label="Distance value" value={convVal} onChange={setConvVal} hint="Proxima Centauri: 4.2465 ly" />
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Input unit</label>
              <div className="grid grid-cols-3 gap-1">
                {(['km', 'mi', 'AU', 'light_min', 'ly', 'pc'] as const).map((u) => (
                  <button
                    key={u}
                    onClick={() => setConvUnit(u)}
                    className={`py-1.5 text-xs rounded font-mono-tabular transition-colors ${
                      convUnit === u ? 'bg-[#38BDF8] text-[#04060A] font-semibold' : 'bg-slate-800/70 text-slate-300 hover:bg-slate-700/70'
                    }`}
                  >
                    {u === 'light_min' ? 'lt-min' : u}
                  </button>
                ))}
              </div>
            </div>
            {conversion && (
              <div className="pt-3 border-t border-slate-700/40 space-y-2">
                <ConvRow label="Kilometers" value={`${formatSci(conversion.km, 4)} km`} />
                <ConvRow label="Miles" value={`${formatSci(conversion.mi, 4)} mi`} />
                <ConvRow label="Astronomical Units" value={`${formatSci(conversion.AU, 5)} AU`} />
                <ConvRow label="Light-minutes" value={`${formatSci(conversion.light_min, 4)} lt-min`} />
                <ConvRow label="Light-years" value={`${formatSci(conversion.ly, 6)} ly`} />
                <ConvRow label="Parsecs" value={`${formatSci(conversion.pc, 6)} pc`} />
                <ConvRow label="Light travel time" value={conversion.lightTravelSec > 86400 * 365 ? `${formatSci(conversion.lightTravelSec / CONSTANTS.YEAR_SECONDS, 4)} yr` : `${formatSci(conversion.lightTravelSec, 3)} s`} />
              </div>
            )}
          </div>
        )}

        {result && (
          <div className="pt-4 border-t border-slate-700/50 space-y-3">
            <div>
              <div className="text-xs text-slate-400">{result.title}</div>
              <div className={`text-xl font-semibold font-mono-tabular mt-1 ${result.valid ? 'text-[#E5A93C]' : 'text-rose-400'}`}>
                {result.formatted}
              </div>
              {result.secondary && (
                <div className="text-xs font-mono-tabular text-slate-300 mt-1">{result.secondary}</div>
              )}
              {result.error && (
                <div className="text-xs text-rose-300 mt-1">{result.error}</div>
              )}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="text-xs text-slate-400">Formula</div>
              <div className="text-xs font-mono-tabular text-sky-300 bg-slate-950/70 px-2.5 py-1.5 rounded">
                {result.formula}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-slate-400">Substituted values</div>
              <div className="text-[11px] font-mono-tabular text-slate-300 bg-slate-950/70 px-2.5 py-1.5 rounded break-all">
                {result.substituted}
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Model assumption: {result.assumption}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};

const Field: React.FC<{ label: string; value: string; onChange: (v: string) => void; hint?: string }> = ({
  label,
  value,
  onChange,
  hint,
}) => (
  <div>
    <label className="block text-xs text-slate-300 mb-1">{label}</label>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-2.5 py-1.5 text-sm font-mono-tabular bg-slate-950/80 border border-slate-700/70 rounded text-slate-100 focus:outline-none focus:border-[#E5A93C]"
    />
    {hint && <p className="text-[11px] text-slate-500 mt-0.5">{hint}</p>}
  </div>
);

const PresetBtn: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <button
    onClick={onClick}
    className="px-2 py-1 text-[11px] bg-slate-800/80 hover:bg-slate-700 text-slate-200 rounded transition-colors"
  >
    {label}
  </button>
);

const ConvRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-center justify-between text-xs gap-2">
    <span className="text-slate-400">{label}</span>
    <span className="font-mono-tabular text-slate-100">{value}</span>
  </div>
);
