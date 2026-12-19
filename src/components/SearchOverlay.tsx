import React, { useMemo, useState } from 'react';
import { Globe, Search, X } from 'lucide-react';
import {
  ALL_SEARCHABLE_ITEMS,
  EARTH_LANDMARKS,
  MARS_LANDMARKS,
  ViewMode,
} from '../data/astronomicalData';

interface SearchResult {
  id: string;
  label: string;
  subtitle: string;
  targetMode: ViewMode;
  kind: 'celestial' | 'landmark';
  lat?: number;
  lon?: number;
  body?: 'earth' | 'mars';
}

interface Props {
  onSelectResult: (res: SearchResult) => void;
  onClose: () => void;
}

export const SearchOverlay: React.FC<Props> = ({ onSelectResult, onClose }) => {
  const [query, setQuery] = useState('');
  const [geoResults, setGeoResults] = useState<SearchResult[]>([]);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState('');

  const allLocal: SearchResult[] = useMemo(() => {
    const items: SearchResult[] = [];
    ALL_SEARCHABLE_ITEMS.forEach((b) => {
      const mode: ViewMode =
        b.category === 'galaxy' ? 'universe' : b.category === 'star' && b.id !== 'sun' ? 'galaxy' : b.category === 'blackhole' ? 'galaxy' : 'solar';
      items.push({
        id: b.id,
        label: b.name,
        subtitle: `${b.classification || b.category} · ${b.epistemicType}`,
        targetMode: b.id === 'iss' || b.id === 'hubble' || b.id === 'jwst' ? 'earth' : b.id === 'mro' ? 'mars' : mode,
        kind: 'celestial',
      });
    });
    EARTH_LANDMARKS.forEach((l) =>
      items.push({
        id: l.id,
        label: l.name,
        subtitle: `Earth · ${l.region}`,
        targetMode: 'earth',
        kind: 'landmark',
        lat: l.lat,
        lon: l.lon,
        body: 'earth',
      }),
    );
    MARS_LANDMARKS.forEach((l) =>
      items.push({
        id: l.id,
        label: l.name,
        subtitle: `Mars · ${l.region}`,
        targetMode: 'mars',
        kind: 'landmark',
        lat: l.lat,
        lon: l.lon,
        body: 'mars',
      }),
    );
    return items;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allLocal.slice(0, 14);
    return allLocal.filter(
      (i) => i.label.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q),
    );
  }, [query, allLocal]);

  const searchNominatim = async () => {
    const q = query.trim();
    if (!q) return;
    setGeoLoading(true);
    setGeoError('');
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
      );
      if (!resp.ok) throw new Error('Geocoding service returned an error');
      const data: Array<{ place_id: number; display_name: string; lat: string; lon: string }> = await resp.json();
      setGeoResults(
        data.map((row) => ({
          id: `osm-${row.place_id}`,
          label: row.display_name.split(',')[0],
          subtitle: `Earth (OpenStreetMap) · ${row.display_name.split(',').slice(1, 3).join(',').trim()}`,
          targetMode: 'earth',
          kind: 'landmark',
          lat: parseFloat(row.lat),
          lon: parseFloat(row.lon),
          body: 'earth',
        })),
      );
    } catch {
      setGeoError('Online geocoding unavailable — showing catalogued Earth cities.');
    } finally {
      setGeoLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/55 flex items-start justify-center pt-20 px-4" onClick={onClose}>
      <div
        className="obs-panel-elevated w-full max-w-lg rounded-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-700/50">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim().length > 2) searchNominatim();
              if (e.key === 'Escape') onClose();
            }}
            placeholder="Search planets, galaxies, Mars craters, or Earth cities (e.g. Lahore)..."
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          <button onClick={onClose} aria-label="Close search" className="p-1 text-slate-400 hover:text-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto obs-scroll divide-y divide-slate-800/70">
          {filtered.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                onSelectResult(item);
                onClose();
              }}
              className="w-full text-left px-4 py-2.5 hover:bg-slate-800/60 transition-colors flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-medium text-slate-100">{item.label}</div>
                <div className="text-xs text-slate-400">{item.subtitle}</div>
              </div>
              <span className="text-[11px] font-mono-tabular text-slate-500 uppercase shrink-0">
                {item.targetMode}
              </span>
            </button>
          ))}

          {geoResults.length > 0 && (
            <div className="px-4 py-1.5 text-[11px] text-sky-300 bg-slate-950/60">
              Live OpenStreetMap Geocoding Results
            </div>
          )}
          {geoResults.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                onSelectResult(item);
                onClose();
              }}
              className="w-full text-left px-4 py-2.5 hover:bg-slate-800/60 transition-colors flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-medium text-slate-100">{item.label}</div>
                <div className="text-xs text-slate-400">{item.subtitle}</div>
              </div>
              <span className="text-[11px] font-mono-tabular text-sky-400 shrink-0">
                {item.lat?.toFixed(2)}, {item.lon?.toFixed(2)}
              </span>
            </button>
          ))}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-700/40 bg-slate-950/60 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400 truncate">
            {geoError || (geoLoading ? 'Searching global Earth locations...' : 'Tip: Search any city worldwide via Nominatim')}
          </span>
          <button
            disabled={geoLoading || !query.trim()}
            onClick={searchNominatim}
            className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            Find on Earth
          </button>
        </div>
      </div>
    </div>
  );
};
