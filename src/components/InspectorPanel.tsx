import React, { useState } from 'react';
import { Bookmark, Globe, MapPin, Trash2, X } from 'lucide-react';
import {
  ALL_SEARCHABLE_ITEMS,
  CelestialBodyData,
  CustomMarker,
  GeoLandmark,
} from '../data/astronomicalData';
import { SelectionPayload } from '../engine/UniverseEngine';

interface Props {
  selection: SelectionPayload;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onSaveCustomMarker: (marker: Omit<CustomMarker, 'id' | 'createdAt'>) => void;
  onDeleteMarker: (id: string) => void;
  onDiveIntoMode: (id: string) => void;
  onClose: () => void;
}

export const InspectorPanel: React.FC<Props> = ({
  selection,
  favorites,
  onToggleFavorite,
  onSaveCustomMarker,
  onDeleteMarker,
  onDiveIntoMode,
  onClose,
}) => {
  const [compareId, setCompareId] = useState<string>('');
  const [pinName, setPinName] = useState('');
  const [pinNote, setPinNote] = useState('');

  if (selection.type === 'globe-point' && selection.body && selection.lat !== undefined && selection.lon !== undefined) {
    const bodyLabel = selection.body === 'earth' ? 'Earth' : 'Mars';
    const latStr = `${Math.abs(selection.lat).toFixed(4)}° ${selection.lat >= 0 ? 'N' : 'S'}`;
    const lonStr = `${Math.abs(selection.lon).toFixed(4)}° ${selection.lon >= 0 ? 'E' : 'W'}`;
    return (
      <aside className="obs-panel-elevated fixed right-4 top-16 z-30 w-[min(350px,calc(100vw-2rem))] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/40">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">{bodyLabel} Coordinates</h2>
            <p className="text-xs text-slate-400">Verified Observation · {selection.body === 'earth' ? 'WGS84' : 'Mars 2000 IAU'}</p>
          </div>
          <button onClick={onClose} aria-label="Close inspector" className="p-1.5 text-slate-400 hover:text-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2 p-2.5 rounded bg-slate-950/70 font-mono-tabular text-xs">
            <div>
              <span className="text-slate-500 block">Latitude</span>
              <span className="text-[#E5A93C]">{latStr}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Longitude</span>
              <span className="text-[#E5A93C]">{lonStr}</span>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-700/40">
            <label className="block text-xs text-slate-300">Save custom marker at this location</label>
            <input
              type="text"
              placeholder="Location name (e.g. Base Camp Alpha)"
              value={pinName}
              onChange={(e) => setPinName(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-950/80 border border-slate-700/70 rounded text-slate-100 focus:outline-none focus:border-[#E5A93C]"
            />
            <textarea
              placeholder="Optional note..."
              rows={2}
              value={pinNote}
              onChange={(e) => setPinNote(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-950/80 border border-slate-700/70 rounded text-slate-100 focus:outline-none focus:border-[#E5A93C]"
            />
            <button
              onClick={() => {
                onSaveCustomMarker({
                  name: pinName.trim() || `${bodyLabel} Pin (${latStr})`,
                  body: selection.body!,
                  lat: selection.lat,
                  lon: selection.lon,
                  note: pinNote.trim(),
                });
                setPinName('');
                setPinNote('');
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold bg-[#E5A93C] hover:bg-amber-400 text-[#04060A] rounded transition-colors"
            >
              <MapPin className="w-3.5 h-3.5" />
              Save Marker
            </button>
          </div>
        </div>
      </aside>
    );
  }

  if (selection.type === 'marker' && selection.data) {
    const marker = selection.data as CustomMarker;
    return (
      <aside className="obs-panel-elevated fixed right-4 top-16 z-30 w-[min(350px,calc(100vw-2rem))] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/40">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">{marker.name}</h2>
            <p className="text-xs text-slate-400">Saved Marker · {marker.body.toUpperCase()}</p>
          </div>
          <button onClick={onClose} aria-label="Close inspector" className="p-1.5 text-slate-400 hover:text-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          {marker.lat !== undefined && marker.lon !== undefined && (
            <div className="font-mono-tabular text-[#E5A93C]">
              {Math.abs(marker.lat).toFixed(4)}° {marker.lat >= 0 ? 'N' : 'S'}, {Math.abs(marker.lon).toFixed(4)}° {marker.lon >= 0 ? 'E' : 'W'}
            </div>
          )}
          {marker.note && <p className="text-slate-300 leading-relaxed">{marker.note}</p>}
          <p className="text-slate-500">Saved locally on {new Date(marker.createdAt).toLocaleDateString()}</p>
          <button
            onClick={() => {
              onDeleteMarker(marker.id);
              onClose();
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2 text-xs text-rose-300 bg-rose-950/40 hover:bg-rose-950/70 border border-rose-800/50 rounded transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove Marker
          </button>
        </div>
      </aside>
    );
  }

  if (selection.type === 'landmark' && selection.data) {
    const lm = selection.data as GeoLandmark;
    return (
      <aside className="obs-panel-elevated fixed right-4 top-16 z-30 w-[min(360px,calc(100vw-2rem))] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/40">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">{lm.name}</h2>
            <p className="text-xs text-slate-400">{lm.epistemicType} · {lm.region}</p>
          </div>
          <button onClick={onClose} aria-label="Close inspector" className="p-1.5 text-slate-400 hover:text-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <p className="text-slate-300 leading-relaxed">{lm.summary}</p>
          <div className="pt-2 border-t border-slate-700/40 space-y-1.5">
            {Object.entries(lm.metrics).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <span className="text-slate-400">{k}</span>
                <span className="font-mono-tabular text-slate-100 text-right">{v}</span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-500 space-y-1">
            <div>Source: {lm.dataSource}</div>
            {lm.resolutionNote && <div>Resolution: {lm.resolutionNote}</div>}
          </div>
        </div>
      </aside>
    );
  }

  if (selection.type === 'celestial' && selection.data) {
    const body = selection.data as CelestialBodyData;
    const isFav = favorites.includes(body.id);
    const compareTarget = compareId ? ALL_SEARCHABLE_ITEMS.find((x) => x.id === compareId) : undefined;
    const canDiveGlobe = body.id === 'earth' || body.id === 'mars' || body.id === 'milky-way' || body.id === 'sun';

    return (
      <aside className="obs-panel-elevated fixed right-4 top-16 max-h-[calc(100vh-9.5rem)] z-30 w-[min(370px,calc(100vw-2rem))] rounded-lg flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-slate-700/40 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-100">{body.name}</h2>
            <p className="text-xs text-slate-400">
              {body.epistemicType} · {body.classification || body.category}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close inspector" className="p-1.5 text-slate-400 hover:text-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto obs-scroll p-4 space-y-4 text-xs">
          <p className="text-slate-300 leading-relaxed">{body.summary}</p>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onToggleFavorite(body.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded transition-colors ${
                isFav
                  ? 'bg-[#E5A93C] text-[#04060A] font-semibold'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              {isFav ? 'Saved' : 'Save Favorite'}
            </button>

            {canDiveGlobe && (
              <button
                onClick={() => onDiveIntoMode(body.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#38BDF8] hover:bg-sky-300 text-[#04060A] font-semibold transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                {body.id === 'milky-way'
                  ? 'Explore Disk'
                  : body.id === 'sun'
                    ? 'Enter Solar System'
                    : `Explore ${body.name} Globe`}
              </button>
            )}
          </div>

          <div className="pt-2 border-t border-slate-700/40 space-y-1.5">
            {Object.entries(body.metrics).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <span className="text-slate-400">{k}</span>
                <span className="font-mono-tabular text-slate-100 text-right">{v}</span>
              </div>
            ))}
          </div>

          {/* Compare two celestial objects side-by-side */}
          <div className="pt-3 border-t border-slate-700/40 space-y-2">
            <label className="block text-xs text-slate-300">Compare with another body</label>
            <select
              value={compareId}
              onChange={(e) => setCompareId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-950/80 border border-slate-700/70 rounded text-slate-100 focus:outline-none focus:border-[#E5A93C]"
            >
              <option value="">Select object to compare...</option>
              {ALL_SEARCHABLE_ITEMS.filter((x) => x.id !== body.id).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.category})
                </option>
              ))}
            </select>

            {compareTarget && (
              <div className="mt-2 p-2.5 rounded bg-slate-950/75 border border-slate-800 space-y-1.5">
                <div className="grid grid-cols-3 text-[11px] text-slate-400 pb-1 border-b border-slate-800">
                  <span>Metric</span>
                  <span className="text-right text-[#E5A93C] truncate">{body.name}</span>
                  <span className="text-right text-[#38BDF8] truncate">{compareTarget.name}</span>
                </div>
                <CompareRow
                  label="Radius"
                  a={body.radiusKm ? `${body.radiusKm.toLocaleString()} km` : '—'}
                  b={compareTarget.radiusKm ? `${compareTarget.radiusKm.toLocaleString()} km` : '—'}
                />
                <CompareRow
                  label="Gravity"
                  a={body.gravityMs2 ? `${body.gravityMs2.toFixed(2)} m/s²` : '—'}
                  b={compareTarget.gravityMs2 ? `${compareTarget.gravityMs2.toFixed(2)} m/s²` : '—'}
                />
                <CompareRow
                  label="Escape vₑ"
                  a={body.escapeVelocityKms ? `${body.escapeVelocityKms.toFixed(2)} km/s` : '—'}
                  b={compareTarget.escapeVelocityKms ? `${compareTarget.escapeVelocityKms.toFixed(2)} km/s` : '—'}
                />
                <CompareRow
                  label="Period"
                  a={body.orbitalPeriodDays ? `${body.orbitalPeriodDays.toFixed(1)} d` : '—'}
                  b={compareTarget.orbitalPeriodDays ? `${compareTarget.orbitalPeriodDays.toFixed(1)} d` : '—'}
                />
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-500">
            Data source: {body.dataSource}
          </div>
        </div>
      </aside>
    );
  }

  return null;
};

const CompareRow: React.FC<{ label: string; a: string; b: string }> = ({ label, a, b }) => (
  <div className="grid grid-cols-3 text-[11px] gap-1">
    <span className="text-slate-400">{label}</span>
    <span className="text-right font-mono-tabular text-slate-100">{a}</span>
    <span className="text-right font-mono-tabular text-slate-100">{b}</span>
  </div>
);
