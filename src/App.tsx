import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Calculator,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  MapPin,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  Search,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BookmarksPanel } from './components/BookmarksPanel';
import { CalculatorsDrawer } from './components/CalculatorsDrawer';
import { InspectorPanel } from './components/InspectorPanel';
import { LabControls } from './components/LabControls';
import { SearchOverlay } from './components/SearchOverlay';
import {
  ALL_SEARCHABLE_ITEMS,
  CustomMarker,
  EARTH_LANDMARKS,
  GUIDED_TOUR_STOPS,
  LabSubMode,
  MARS_LANDMARKS,
  UserRoute,
  ViewMode,
} from './data/astronomicalData';
import { haversineKm } from './engine/physics';
import { LabParams, SelectionPayload, UniverseEngine } from './engine/UniverseEngine';

const STORAGE_KEYS = {
  markers: 'cosmos_obs_markers_v1',
  favorites: 'cosmos_obs_favorites_v1',
  routes: 'cosmos_obs_routes_v1',
};

const NAV_MODES: Array<{ id: ViewMode; label: string }> = [
  { id: 'universe', label: 'Universe' },
  { id: 'galaxy', label: 'Milky Way' },
  { id: 'solar', label: 'Solar System' },
  { id: 'earth', label: 'Earth' },
  { id: 'mars', label: 'Mars' },
  { id: 'lab', label: 'Lab' },
];

const DEFAULT_LAB_PARAMS: LabParams = {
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

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UniverseEngine | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>('solar');
  const [modeHistory, setModeHistory] = useState<ViewMode[]>(['solar']);
  const [labSubMode, setLabSubMode] = useState<LabSubMode>('gargantua');
  const [labParams, setLabParams] = useState<LabParams>(DEFAULT_LAB_PARAMS);
  const [tesseractVerts, setTesseractVerts] = useState<number[][]>([]);

  const [paused, setPaused] = useState(false);
  const [timeSpeed, setTimeSpeed] = useState(1);
  const [expandedScale, setExpandedScale] = useState(false);
  const [showOrbits, setShowOrbits] = useState(true);
  const [showGraticule, setShowGraticule] = useState(true);
  const [showMarsWire, setShowMarsWire] = useState(false);
  const [earthImageryMode, setEarthImageryMode] = useState<'procedural' | 'satellite'>('procedural');
  const [imageryMsg, setImageryMsg] = useState<string>('Procedural relief globe');
  const [imageryLoading, setImageryLoading] = useState(false);

  const [pinMode, setPinMode] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePts, setMeasurePts] = useState<Array<{ body: 'earth' | 'mars'; lat: number; lon: number }>>([]);
  const [hoverCoords, setHoverCoords] = useState<{ lat: number; lon: number; body: 'earth' | 'mars' } | null>(null);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Overlays / drawers (only one right-side drawer open at a time)
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'inspector' | 'calculators' | 'bookmarks' | 'lab'>('none');
  const [searchOpen, setSearchOpen] = useState(false);
  const [selection, setSelection] = useState<SelectionPayload | null>(null);
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [locationLabel, setLocationLabel] = useState<string>('Lahore');

  // Persisted user data
  const [markers, setMarkers] = useState<CustomMarker[]>(() => readStorage(STORAGE_KEYS.markers, []));
  const [favorites, setFavorites] = useState<string[]>(() => readStorage(STORAGE_KEYS.favorites, ['earth', 'mars', 'saturn']));
  const [routes, setRoutes] = useState<UserRoute[]>(() => readStorage(STORAGE_KEYS.routes, []));

  const measureModeRef = useRef(measureMode);
  measureModeRef.current = measureMode;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.markers, JSON.stringify(markers));
    } catch {
      // ignore quota errors
    }
    engineRef.current?.syncCustomMarkers(markers);
  }, [markers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
    } catch {
      // ignore
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.routes, JSON.stringify(routes));
    } catch {
      // ignore
    }
  }, [routes]);

  // Mount Three.js engine once inside isolated container
  useEffect(() => {
    if (!mountRef.current) return;
    try {
      const engine = new UniverseEngine(mountRef.current, {
        onSelect: (payload) => {
          setSelection(payload);
          if (payload.type === 'globe-point' && measureModeRef.current && payload.body && payload.lat !== undefined && payload.lon !== undefined) {
            setMeasurePts((prev) => {
              const next = prev.length >= 2 || (prev.length === 1 && prev[0].body !== payload.body)
                ? [{ body: payload.body!, lat: payload.lat!, lon: payload.lon! }]
                : [...prev, { body: payload.body!, lat: payload.lat!, lon: payload.lon! }];
              return next;
            });
          } else {
            setActiveDrawer('inspector');
          }
          if (payload.type === 'landmark' && payload.data && 'name' in payload.data) {
            setLocationLabel(payload.data.name);
          }
        },
        onImageryStatus: (status, message) => {
          setImageryLoading(status === 'loading');
          if (message) setImageryMsg(message);
        },
        onHoverCoords: (coords) => setHoverCoords(coords),
        onTesseractVertices: (verts) => setTesseractVerts(verts),
      });
      engine.syncCustomMarkers(readStorage<CustomMarker[]>(STORAGE_KEYS.markers, []));
      engineRef.current = engine;
    } catch {
      setWebglError('WebGL is unavailable in this browser environment. Please enable hardware acceleration or use a WebGL-capable browser.');
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') setDockCollapsed((c) => !c);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const switchMode = useCallback((next: ViewMode, pushHistory = true) => {
    setMode(next);
    setPinMode(false);
    setMeasureMode(false);
    setMeasurePts([]);
    engineRef.current?.setPinPlacementMode(false);
    engineRef.current?.setMeasureMode(false);
    engineRef.current?.setMode(next, true);
    if (pushHistory) {
      setModeHistory((prev) => (prev[prev.length - 1] === next ? prev : [...prev.slice(-12), next]));
    }
    if (next === 'lab') {
      setActiveDrawer('lab');
    } else if (activeDrawer === 'lab') {
      setActiveDrawer('none');
    }
  }, [activeDrawer]);

  const goBack = () => {
    if (modeHistory.length <= 1) return;
    const nextHist = modeHistory.slice(0, -1);
    const prevMode = nextHist[nextHist.length - 1];
    setModeHistory(nextHist);
    switchMode(prevMode, false);
  };

  const handleLabSubChange = (sub: LabSubMode) => {
    setLabSubMode(sub);
    engineRef.current?.setLabSubMode(sub, true);
  };

  const handleLabParamsChange = (patch: Partial<LabParams>) => {
    setLabParams((prev) => {
      const merged = { ...prev, ...patch };
      engineRef.current?.updateLabParams(merged);
      return merged;
    });
  };

  const handleTogglePause = () => {
    setPaused((p) => {
      engineRef.current?.setPaused(!p);
      return !p;
    });
  };

  const handleCycleSpeed = () => {
    const speeds = [0.25, 1, 3, 10];
    const next = speeds[(speeds.indexOf(timeSpeed) + 1) % speeds.length];
    setTimeSpeed(next);
    engineRef.current?.setTimeSpeed(next);
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // fullscreen may be restricted inside sandboxed iframes
    }
  };

  const handleSaveMarker = (input: Omit<CustomMarker, 'id' | 'createdAt'>) => {
    const newMarker: CustomMarker = {
      ...input,
      id: `m-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setMarkers((prev) => [newMarker, ...prev]);
    setPinMode(false);
    engineRef.current?.setPinPlacementMode(false);
    setSelection({ type: 'marker', data: newMarker });
  };

  const handleDeleteMarker = (id: string) => {
    setMarkers((prev) => prev.filter((m) => m.id !== id));
  };

  const handleToggleFavorite = (id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]));
  };

  const handleAddRoute = (input: Omit<UserRoute, 'id' | 'createdAt'>) => {
    setRoutes((prev) => [{ ...input, id: `r-${Date.now()}`, createdAt: new Date().toISOString() }, ...prev]);
  };

  const handleResetSaved = () => {
    setMarkers([]);
    setFavorites([]);
    setRoutes([]);
    localStorage.removeItem(STORAGE_KEYS.markers);
    localStorage.removeItem(STORAGE_KEYS.favorites);
    localStorage.removeItem(STORAGE_KEYS.routes);
    engineRef.current?.syncCustomMarkers([]);
  };

  const jumpToTourStop = (idx: number) => {
    const stop = GUIDED_TOUR_STOPS[idx];
    if (!stop) return;
    setTourIndex(idx);
    switchMode(stop.mode);
    if (stop.labSubMode) {
      setLabSubMode(stop.labSubMode);
      engineRef.current?.setLabSubMode(stop.labSubMode, true);
    }
    if (stop.lat !== undefined && stop.lon !== undefined && (stop.mode === 'earth' || stop.mode === 'mars')) {
      setTimeout(() => {
        engineRef.current?.flyToLatLon(stop.mode as 'earth' | 'mars', stop.lat!, stop.lon!, 12.2, true);
      }, 60);
    } else if (stop.focusId) {
      setTimeout(() => {
        engineRef.current?.focusObject(stop.focusId!);
      }, 60);
    }
  };

  const measuredDistance = useMemo(() => {
    if (measurePts.length !== 2 || measurePts[0].body !== measurePts[1].body) return null;
    const radius = measurePts[0].body === 'mars' ? 3389.5 : 6371;
    return haversineKm(measurePts[0].lat, measurePts[0].lon, measurePts[1].lat, measurePts[1].lon, radius);
  }, [measurePts]);

  // Dynamic breadcrumb hierarchy
  const breadcrumbs: Array<{ label: string; onClick?: () => void }> = useMemo(() => {
    const items: Array<{ label: string; onClick?: () => void }> = [
      { label: 'Universe', onClick: () => switchMode('universe') },
    ];
    if (mode === 'galaxy' || mode === 'solar' || mode === 'earth' || mode === 'mars') {
      items.push({ label: 'Milky Way', onClick: () => switchMode('galaxy') });
    }
    if (mode === 'solar' || mode === 'earth' || mode === 'mars') {
      items.push({ label: 'Solar System', onClick: () => switchMode('solar') });
    }
    if (mode === 'earth') {
      items.push({ label: 'Earth', onClick: () => switchMode('earth') });
      items.push({ label: locationLabel });
    } else if (mode === 'mars') {
      items.push({ label: 'Mars', onClick: () => switchMode('mars') });
      items.push({ label: locationLabel === 'Lahore' ? 'Jezero Crater' : locationLabel });
    } else if (mode === 'lab') {
      items.push({ label: 'Interstellar Lab' });
      const labels: Record<LabSubMode, string> = {
        gargantua: 'Gargantua',
        wormhole: 'Morris–Thorne Wormhole',
        miller: "Miller's Planet",
        tesseract: '4D Tesseract',
        timedilation: 'Time Dilation Well',
      };
      items.push({ label: labels[labSubMode] });
    }
    return items;
  }, [mode, labSubMode, locationLabel, switchMode]);

  const contextDisclosure = useMemo(() => {
    if (mode === 'universe') return 'Catalogued galaxies (SIMBAD/NED) · Distances compressed logarithmically';
    if (mode === 'galaxy') return 'Milky Way spiral model · Procedural star distribution around Sgr A*';
    if (mode === 'solar') return 'Keplerian orbital parameters (NASA/JPL) · Radii & distances scaled for visibility';
    if (mode === 'earth') return `${imageryMsg} · Schematic satellite orbits (not live TLE)`;
    if (mode === 'mars') return 'Mars MOLA-inspired relief · Verified NASA rover landing coordinates';
    if (labSubMode === 'gargantua') return 'Scientific visualization · Relativistic lensing shader (not a photograph)';
    if (labSubMode === 'wormhole') return 'Theoretical concept · Morris–Thorne geometry (not experimentally observed)';
    if (labSubMode === 'miller') return 'Hypothetical scenario · Film premise separated from Schwarzschild equations';
    if (labSubMode === 'tesseract') return 'Mathematical projection · 4th spatial axis (w), distinct from spacetime time';
    return 'Scientific model · Schwarzschild gravity well & Lorentz factor';
  }, [mode, labSubMode, imageryMsg]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#04060A]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#04060A] p-6">
          <div className="obs-panel-elevated max-w-md p-6 rounded-lg text-center space-y-2">
            <h1 className="text-lg font-semibold text-slate-100">3D Viewport Unavailable</h1>
            <p className="text-sm text-slate-400">{webglError}</p>
          </div>
        </div>
      )}

      {/* Top Navigation Bar: single-row 3-zone contract */}
      <header className="obs-panel fixed top-0 left-0 right-0 z-20 h-12 px-4 flex items-center justify-between gap-4 border-t-0 border-x-0">
        <button
          onClick={() => switchMode('solar')}
          className="text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0 hover:text-[#E5A93C] transition-colors"
        >
          Cosmos Observatory
        </button>

        <nav className="flex items-center gap-1 overflow-x-auto obs-scroll" aria-label="Exploration modes">
          {NAV_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => switchMode(m.id)}
              className={`px-3 py-1.5 text-xs rounded whitespace-nowrap shrink-0 transition-colors ${
                mode === m.id
                  ? 'bg-[#E5A93C] text-[#04060A] font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              {m.label}
            </button>
          ))}
        </nav>

        <button
          onClick={() => setSearchOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-slate-800/90 hover:bg-slate-700 text-slate-100 rounded whitespace-nowrap shrink-0 transition-colors"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Search</span>
        </button>
      </header>

      {/* Quiet Breadcrumb Hierarchy & Scientific Disclosure (top-left, unobtrusive) */}
      <div className="fixed top-14 left-4 z-10 pointer-events-none max-w-[min(560px,calc(100vw-2rem))] space-y-1">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300 pointer-events-auto">
          {breadcrumbs.map((b, i) => (
            <React.Fragment key={`${b.label}-${i}`}>
              {i > 0 && <span className="text-slate-600" aria-hidden="true">›</span>}
              {b.onClick ? (
                <button onClick={b.onClick} className="hover:text-[#E5A93C] transition-colors whitespace-nowrap">
                  {b.label}
                </button>
              ) : (
                <span className="text-slate-100 font-medium whitespace-nowrap">{b.label}</span>
              )}
            </React.Fragment>
          ))}
        </div>
        <div className="text-[11px] text-slate-400">
          {contextDisclosure}
        </div>
        {hoverCoords && (mode === 'earth' || mode === 'mars') && (
          <div className="text-[11px] font-mono-tabular text-[#E5A93C]">
            {Math.abs(hoverCoords.lat).toFixed(3)}° {hoverCoords.lat >= 0 ? 'N' : 'S'} · {Math.abs(hoverCoords.lon).toFixed(3)}° {hoverCoords.lon >= 0 ? 'E' : 'W'}
          </div>
        )}
      </div>

      {/* Measure Distance Readout */}
      {measureMode && (
        <div className="obs-panel fixed top-14 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-lg text-xs flex items-center gap-3">
          <span className="text-slate-300">
            {measuredDistance !== null
              ? `Great-circle distance: `
              : `Click ${measurePts.length === 0 ? 'two points' : 'a second point'} on ${mode === 'earth' ? 'Earth' : 'Mars'}`}
          </span>
          {measuredDistance !== null && (
            <span className="font-mono-tabular font-semibold text-[#E5A93C]">
              {measuredDistance.toLocaleString('en-US', { maximumFractionDigits: 1 })} km
            </span>
          )}
          <button
            onClick={() => {
              setMeasureMode(false);
              setMeasurePts([]);
              engineRef.current?.setMeasureMode(false);
            }}
            className="text-slate-400 hover:text-white"
          >
            Done
          </button>
        </div>
      )}

      {/* Guided Tour Active Banner */}
      {tourIndex !== null && (
        <div className="obs-panel-elevated fixed bottom-20 left-1/2 -translate-x-1/2 z-20 w-[min(520px,calc(100vw-2rem))] p-3.5 rounded-lg flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-[#E5A93C] font-mono-tabular">
              Tour Stop {tourIndex + 1} of {GUIDED_TOUR_STOPS.length}
            </div>
            <div className="text-sm font-semibold text-slate-100 truncate">{GUIDED_TOUR_STOPS[tourIndex].title}</div>
            <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">{GUIDED_TOUR_STOPS[tourIndex].description}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              aria-label="Previous tour stop"
              onClick={() => jumpToTourStop((tourIndex - 1 + GUIDED_TOUR_STOPS.length) % GUIDED_TOUR_STOPS.length)}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-200"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              aria-label="Next tour stop"
              onClick={() => jumpToTourStop((tourIndex + 1) % GUIDED_TOUR_STOPS.length)}
              className="p-1.5 bg-[#E5A93C] hover:bg-amber-400 rounded text-[#04060A]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => setTourIndex(null)}
              className="ml-1 px-2 py-1 text-xs text-slate-400 hover:text-white"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {/* Right-Side Contextual Drawers (closed on boot so 3D viewport stays 100% open) */}
      {activeDrawer === 'inspector' && selection && (
        <InspectorPanel
          selection={selection}
          favorites={favorites}
          onToggleFavorite={handleToggleFavorite}
          onSaveCustomMarker={handleSaveMarker}
          onDeleteMarker={handleDeleteMarker}
          onDiveIntoMode={(id) => {
            if (id === 'earth') switchMode('earth');
            else if (id === 'mars') switchMode('mars');
            else if (id === 'milky-way') switchMode('galaxy');
            else if (id === 'sun') switchMode('solar');
            setActiveDrawer('none');
          }}
          onClose={() => setActiveDrawer('none')}
        />
      )}

      {activeDrawer === 'calculators' && <CalculatorsDrawer onClose={() => setActiveDrawer('none')} />}

      {activeDrawer === 'bookmarks' && (
        <BookmarksPanel
          markers={markers}
          favorites={favorites}
          routes={routes}
          onJumpToMarker={(m) => {
            if ((m.body === 'earth' || m.body === 'mars') && m.lat !== undefined && m.lon !== undefined) {
              switchMode(m.body);
              setTimeout(() => engineRef.current?.flyToLatLon(m.body as 'earth' | 'mars', m.lat!, m.lon!, 11.8, true), 50);
              setLocationLabel(m.name);
            }
            setActiveDrawer('none');
          }}
          onJumpToFavorite={(id) => {
            const item = ALL_SEARCHABLE_ITEMS.find((x) => x.id === id);
            if (!item) return;
            const target: ViewMode = item.category === 'galaxy' ? 'universe' : item.id === 'iss' || item.id === 'hubble' || item.id === 'jwst' ? 'earth' : item.id === 'mro' ? 'mars' : 'solar';
            switchMode(target);
            setTimeout(() => engineRef.current?.focusObject(id), 60);
            setSelection({ type: 'celestial', data: item });
            setActiveDrawer('inspector');
          }}
          onDeleteMarker={handleDeleteMarker}
          onToggleFavorite={handleToggleFavorite}
          onAddRoute={handleAddRoute}
          onDeleteRoute={(id) => setRoutes((prev) => prev.filter((r) => r.id !== id))}
          onResetAll={handleResetSaved}
          onClose={() => setActiveDrawer('none')}
        />
      )}

      {activeDrawer === 'lab' && mode === 'lab' && (
        <LabControls
          subMode={labSubMode}
          params={labParams}
          tesseractVerts={tesseractVerts}
          onChangeSubMode={handleLabSubChange}
          onChangeParams={handleLabParamsChange}
          onClose={() => setActiveDrawer('none')}
        />
      )}

      {/* Search Overlay */}
      {searchOpen && (
        <SearchOverlay
          onClose={() => setSearchOpen(false)}
          onSelectResult={(res) => {
            switchMode(res.targetMode);
            if (res.kind === 'landmark' && res.body && res.lat !== undefined && res.lon !== undefined) {
              setLocationLabel(res.label);
              setTimeout(() => {
                engineRef.current?.flyToLatLon(res.body!, res.lat!, res.lon!, 11.2, true);
              }, 60);
              const lm = (res.body === 'earth' ? EARTH_LANDMARKS : MARS_LANDMARKS).find((x) => x.id === res.id);
              if (lm) {
                setSelection({ type: 'landmark', data: lm });
                setActiveDrawer('inspector');
              }
            } else {
              const item = ALL_SEARCHABLE_ITEMS.find((x) => x.id === res.id);
              if (item) {
                setSelection({ type: 'celestial', data: item });
                setActiveDrawer('inspector');
                setTimeout(() => engineRef.current?.focusObject(item.id), 60);
              }
            }
          }}
        />
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[96vw]">
        <button
          onClick={() => setDockCollapsed((c) => !c)}
          className="obs-panel mb-1 px-2.5 py-0.5 rounded-full text-[11px] text-slate-300 hover:text-white flex items-center gap-1 transition-colors"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
        </button>

        {!dockCollapsed && (
          <div className="obs-panel px-2.5 py-1.5 rounded-lg flex items-center gap-1 overflow-x-auto obs-scroll max-w-[96vw]">
            <DockBtn title="Previous view" onClick={goBack} disabled={modeHistory.length <= 1}>
              <ArrowLeft className="w-3.5 h-3.5" />
            </DockBtn>
            <DockBtn title={paused ? 'Play simulation' : 'Pause simulation'} onClick={handleTogglePause}>
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </DockBtn>
            <button
              onClick={handleCycleSpeed}
              title="Change simulation speed"
              className="px-2 py-1.5 text-[11px] font-mono-tabular text-slate-200 hover:bg-slate-800 rounded whitespace-nowrap shrink-0"
            >
              {timeSpeed}×
            </button>

            <span className="h-4 w-px bg-slate-700/60 mx-1 shrink-0" />

            {/* Mode-specific controls */}
            {mode === 'solar' && (
              <>
                <DockToggle
                  active={showOrbits}
                  label="Orbits"
                  onClick={() => {
                    setShowOrbits((v) => {
                      engineRef.current?.setShowOrbits(!v);
                      return !v;
                    });
                  }}
                />
                <DockToggle
                  active={expandedScale}
                  label={expandedScale ? 'Wide Scale' : 'Compact'}
                  onClick={() => {
                    setExpandedScale((v) => {
                      engineRef.current?.setExpandedScale(!v);
                      return !v;
                    });
                  }}
                />
              </>
            )}

            {mode === 'earth' && (
              <>
                <DockToggle
                  active={earthImageryMode === 'satellite'}
                  label={imageryLoading ? 'Loading...' : earthImageryMode === 'satellite' ? 'Satellite' : 'Relief Map'}
                  onClick={() => {
                    const next = earthImageryMode === 'procedural' ? 'satellite' : 'procedural';
                    setEarthImageryMode(next);
                    engineRef.current?.setEarthImageryMode(next);
                  }}
                />
                <DockToggle
                  active={showGraticule}
                  label="Grid"
                  onClick={() => {
                    setShowGraticule((v) => {
                      engineRef.current?.setShowGraticule(!v);
                      return !v;
                    });
                  }}
                />
                <DockToggle
                  active={pinMode}
                  label="Add Pin"
                  icon={<MapPin className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setPinMode((v) => {
                      const next = !v;
                      if (next) {
                        setMeasureMode(false);
                        engineRef.current?.setMeasureMode(false);
                      }
                      engineRef.current?.setPinPlacementMode(next);
                      return next;
                    });
                  }}
                />
                <DockToggle
                  active={measureMode}
                  label="Measure"
                  icon={<Ruler className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setMeasureMode((v) => {
                      const next = !v;
                      setMeasurePts([]);
                      if (next) {
                        setPinMode(false);
                        engineRef.current?.setPinPlacementMode(false);
                      }
                      engineRef.current?.setMeasureMode(next);
                      return next;
                    });
                  }}
                />
              </>
            )}

            {mode === 'mars' && (
              <>
                <DockToggle
                  active={showMarsWire}
                  label="Topo Grid"
                  onClick={() => {
                    setShowMarsWire((v) => {
                      engineRef.current?.setShowMarsWire(!v);
                      return !v;
                    });
                  }}
                />
                <DockToggle
                  active={pinMode}
                  label="Add Pin"
                  icon={<MapPin className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setPinMode((v) => {
                      const next = !v;
                      if (next) {
                        setMeasureMode(false);
                        engineRef.current?.setMeasureMode(false);
                      }
                      engineRef.current?.setPinPlacementMode(next);
                      return next;
                    });
                  }}
                />
                <DockToggle
                  active={measureMode}
                  label="Measure"
                  icon={<Ruler className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setMeasureMode((v) => {
                      const next = !v;
                      setMeasurePts([]);
                      if (next) {
                        setPinMode(false);
                        engineRef.current?.setPinPlacementMode(false);
                      }
                      engineRef.current?.setMeasureMode(next);
                      return next;
                    });
                  }}
                />
              </>
            )}

            {mode === 'lab' && (
              <DockToggle
                active={activeDrawer === 'lab'}
                label="Lab Controls"
                icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
                onClick={() => setActiveDrawer((d) => (d === 'lab' ? 'none' : 'lab'))}
              />
            )}

            <span className="h-4 w-px bg-slate-700/60 mx-1 shrink-0" />

            {/* Core Tools */}
            <DockToggle
              active={tourIndex !== null}
              label="Tour"
              icon={<Compass className="w-3.5 h-3.5" />}
              onClick={() => (tourIndex === null ? jumpToTourStop(0) : setTourIndex(null))}
            />
            <DockToggle
              active={activeDrawer === 'calculators'}
              label="Calculators"
              icon={<Calculator className="w-3.5 h-3.5" />}
              onClick={() => setActiveDrawer((d) => (d === 'calculators' ? 'none' : 'calculators'))}
            />
            <DockToggle
              active={activeDrawer === 'bookmarks'}
              label="Bookmarks"
              icon={<Bookmark className="w-3.5 h-3.5" />}
              onClick={() => setActiveDrawer((d) => (d === 'bookmarks' ? 'none' : 'bookmarks'))}
            />

            <span className="h-4 w-px bg-slate-700/60 mx-1 shrink-0" />

            <DockBtn title="Zoom in" onClick={() => engineRef.current?.zoomStep(0.75)}>
              <ZoomIn className="w-3.5 h-3.5" />
            </DockBtn>
            <DockBtn title="Zoom out" onClick={() => engineRef.current?.zoomStep(1.33)}>
              <ZoomOut className="w-3.5 h-3.5" />
            </DockBtn>
            <DockBtn title="Reset camera" onClick={() => engineRef.current?.resetCamera()}>
              <RotateCcw className="w-3.5 h-3.5" />
            </DockBtn>
            <DockBtn title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={handleToggleFullscreen}>
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </DockBtn>
          </div>
        )}
      </div>
    </div>
  );
}

const DockBtn: React.FC<{ title: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }> = ({
  title,
  onClick,
  disabled,
  children,
}) => (
  <button
    title={title}
    aria-label={title}
    disabled={disabled}
    onClick={onClick}
    className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 rounded shrink-0 transition-colors"
  >
    {children}
  </button>
);

const DockToggle: React.FC<{ active: boolean; label: string; icon?: React.ReactNode; onClick: () => void }> = ({
  active,
  label,
  icon,
  onClick,
}) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded whitespace-nowrap shrink-0 transition-colors ${
      active
        ? 'bg-[#38BDF8]/20 text-sky-200 border border-[#38BDF8]/50'
        : 'text-slate-300 hover:text-white hover:bg-slate-800 border border-transparent'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);
