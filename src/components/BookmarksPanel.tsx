import React, { useState } from 'react';
import { MapPin, Route, RotateCcw, Trash2, X } from 'lucide-react';
import { ALL_SEARCHABLE_ITEMS, CustomMarker, EARTH_LANDMARKS, MARS_LANDMARKS, UserRoute } from '../data/astronomicalData';
import { haversineKm } from '../engine/physics';

interface Props {
  markers: CustomMarker[];
  favorites: string[];
  routes: UserRoute[];
  onJumpToMarker: (m: CustomMarker) => void;
  onJumpToFavorite: (id: string) => void;
  onDeleteMarker: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onAddRoute: (route: Omit<UserRoute, 'id' | 'createdAt'>) => void;
  onDeleteRoute: (id: string) => void;
  onResetAll: () => void;
  onClose: () => void;
}

export const BookmarksPanel: React.FC<Props> = ({
  markers,
  favorites,
  routes,
  onJumpToMarker,
  onJumpToFavorite,
  onDeleteMarker,
  onToggleFavorite,
  onAddRoute,
  onDeleteRoute,
  onResetAll,
  onClose,
}) => {
  const [tab, setTab] = useState<'markers' | 'favorites' | 'routes'>('markers');
  const [routeFrom, setRouteFrom] = useState('lahore');
  const [routeTo, setRouteTo] = useState('london');
  const [routeName, setRouteName] = useState('');

  const allGeo = [...EARTH_LANDMARKS, ...MARS_LANDMARKS];

  const handleCreateRoute = () => {
    const a = allGeo.find((g) => g.id === routeFrom);
    const b = allGeo.find((g) => g.id === routeTo);
    if (!a || !b || a.body !== b.body) return;
    const radius = a.body === 'mars' ? 3389.5 : 6371;
    const km = haversineKm(a.lat, a.lon, b.lat, b.lon, radius);
    onAddRoute({
      name: routeName.trim() || `${a.name} to ${b.name}`,
      fromId: a.id,
      toId: b.id,
      fromLabel: a.name,
      toLabel: b.name,
      distanceLabel: `${km.toLocaleString('en-US', { maximumFractionDigits: 1 })} km (${a.body === 'mars' ? 'Mars' : 'Earth'})`,
    });
    setRouteName('');
  };

  return (
    <aside className="obs-panel-elevated fixed right-4 top-16 bottom-20 z-30 w-[min(370px,calc(100vw-2rem))] rounded-lg flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/40 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Bookmarks & Routes</h2>
          <p className="text-xs text-slate-400">Saved locally in browser storage</p>
        </div>
        <button onClick={onClose} aria-label="Close bookmarks" className="p-1.5 text-slate-400 hover:text-slate-100">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1 p-2 border-b border-slate-700/40 shrink-0 bg-slate-950/40">
        {(['markers', 'favorites', 'routes'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`py-1.5 text-xs rounded capitalize transition-colors ${
              tab === t ? 'bg-[#E5A93C] text-[#04060A] font-semibold' : 'text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto obs-scroll p-4 space-y-3 text-xs">
        {tab === 'markers' && (
          <>
            {markers.length === 0 ? (
              <p className="text-slate-400 leading-relaxed">
                No custom markers yet. Switch to Earth or Mars, enable Add Marker in the bottom dock, and click any coordinate on the globe.
              </p>
            ) : (
              markers.map((m) => (
                <div key={m.id} className="p-2.5 rounded bg-slate-950/65 border border-slate-800 flex items-start justify-between gap-2">
                  <button onClick={() => onJumpToMarker(m)} className="text-left flex-1">
                    <div className="font-medium text-slate-100 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#38BDF8]" />
                      {m.name}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                      {m.body.toUpperCase()} · {m.lat?.toFixed(2)}°, {m.lon?.toFixed(2)}°
                    </div>
                    {m.note && <p className="text-slate-400 mt-1">{m.note}</p>}
                  </button>
                  <button onClick={() => onDeleteMarker(m.id)} aria-label="Delete marker" className="p-1 text-slate-500 hover:text-rose-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </>
        )}

        {tab === 'favorites' && (
          <>
            {favorites.length === 0 ? (
              <p className="text-slate-400 leading-relaxed">
                Click any planet, moon, galaxy, or spacecraft in the 3D scene and choose Save Favorite.
              </p>
            ) : (
              favorites.map((id) => {
                const item = ALL_SEARCHABLE_ITEMS.find((x) => x.id === id);
                if (!item) return null;
                return (
                  <div key={id} className="p-2.5 rounded bg-slate-950/65 border border-slate-800 flex items-center justify-between gap-2">
                    <button onClick={() => onJumpToFavorite(id)} className="text-left flex-1">
                      <div className="font-medium text-slate-100">{item.name}</div>
                      <div className="text-[11px] text-slate-400">{item.classification || item.category}</div>
                    </button>
                    <button onClick={() => onToggleFavorite(id)} aria-label="Remove favorite" className="p-1 text-slate-500 hover:text-rose-400">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </>
        )}

        {tab === 'routes' && (
          <div className="space-y-3">
            <div className="space-y-2 p-2.5 rounded bg-slate-950/65 border border-slate-800">
              <div className="text-slate-300 font-medium">Great-circle route calculator</div>
              <select
                value={routeFrom}
                onChange={(e) => setRouteFrom(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-slate-100"
              >
                {allGeo.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.body})
                  </option>
                ))}
              </select>
              <select
                value={routeTo}
                onChange={(e) => setRouteTo(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-slate-100"
              >
                {allGeo.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.body})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Route name (optional)"
                value={routeName}
                onChange={(e) => setRouteName(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-slate-100"
              />
              <button
                onClick={handleCreateRoute}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-[#E5A93C] hover:bg-amber-400 text-[#04060A] font-semibold rounded"
              >
                <Route className="w-3.5 h-3.5" />
                Calculate & Save Route
              </button>
              <p className="text-[11px] text-slate-500">Both locations must be on the same planet (Earth or Mars).</p>
            </div>

            {routes.map((r) => (
              <div key={r.id} className="p-2.5 rounded bg-slate-950/65 border border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-100">{r.name}</div>
                  <div className="text-[11px] text-slate-400">{r.fromLabel} → {r.toLabel}</div>
                  <div className="text-[11px] font-mono-tabular text-[#E5A93C] mt-0.5">{r.distanceLabel}</div>
                </div>
                <button onClick={() => onDeleteRoute(r.id)} aria-label="Delete route" className="p-1 text-slate-500 hover:text-rose-400">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="px-4 py-3 border-t border-slate-700/40 shrink-0">
        <button
          onClick={onResetAll}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs text-slate-300 hover:text-rose-300 bg-slate-900 hover:bg-slate-800 border border-slate-700/60 rounded transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Saved Data
        </button>
      </div>
    </aside>
  );
};
