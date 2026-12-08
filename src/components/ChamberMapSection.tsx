// Source: N/A — agent-authored from GMP React patterns
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  MapPin,
  Navigation,
  RefreshCw,
  Route as RouteIcon,
  Search,
} from 'lucide-react';
import { CHAMBER_ADDRESSES } from '../lib/chamberConfig';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

interface LatLngPoint {
  lat: number;
  lng: number;
}

type TravelModeOption = 'DRIVING' | 'TWO_WHEELER' | 'WALKING';

interface PolylineLike {
  setMap: (map: unknown) => void;
  getMap: () => unknown;
  setOptions: (opts: { strokeColor: string; strokeOpacity: number; strokeWeight: number }) => void;
}

interface ComputedRouteLike {
  distanceMeters?: number;
  durationMillis?: number;
  viewport?: unknown;
  createPolylines: () => PolylineLike[];
}

interface RoutesLibLike {
  Route: {
    computeRoutes: (req: {
      origin: LatLngPoint;
      destination: LatLngPoint;
      travelMode: TravelModeOption;
      fields: string[];
    }) => Promise<{ routes?: ComputedRouteLike[] }>;
  };
}

interface PlacePredictionLike {
  placeId?: string;
  mainText?: { text?: string };
  secondaryText?: { text?: string };
  text?: { text?: string };
  toPlace: () => {
    fetchFields: (opts: { fields: string[] }) => Promise<void>;
    location?: { lat: () => number; lng: () => number };
    formattedAddress?: string;
    displayName?: string;
  };
}

interface PlacesLibLike {
  AutocompleteSessionToken: new () => unknown;
  Place: {
    searchByText: (req: {
      textQuery: string;
      fields: string[];
      maxResultCount?: number;
    }) => Promise<{
      places?: Array<{
        displayName?: string;
        formattedAddress?: string;
        location?: { lat: () => number; lng: () => number };
        googleMapsURI?: string;
      }>;
    }>;
  };
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      sessionToken?: unknown;
      includedRegionCodes?: string[];
    }) => Promise<{
      suggestions?: Array<{ placePrediction?: PlacePredictionLike }>;
    }>;
  };
}

interface ResolvedPlace {
  key: 'high_court' | 'office_chamber';
  label: string;
  subtitle: string;
  query: string;
  displayName: string;
  formattedAddress: string;
  location: LatLngPoint;
  googleMapsUri?: string;
}

interface AutocompleteCandidate {
  placeId: string;
  mainText: string;
  secondaryText: string;
  placePrediction: PlacePredictionLike;
}

type ComputeRoutesPromise = Promise<{ routes?: ComputedRouteLike[] }>;

const CHAMBER_SEARCH_TARGETS: Array<{
  key: 'high_court' | 'office_chamber';
  label: string;
  subtitle: string;
  query: string;
}> = [
  {
    key: 'high_court',
    label: CHAMBER_ADDRESSES.highCourtChamber.name,
    subtitle: 'Primary Filing & Certified Copy Pickup Desk',
    query: CHAMBER_ADDRESSES.highCourtChamber.mapQuery,
  },
  {
    key: 'office_chamber',
    label: CHAMBER_ADDRESSES.officeChamber.name,
    subtitle: 'Evening Legal Conferences & Brief Review',
    query: CHAMBER_ADDRESSES.officeChamber.mapQuery,
  },
];

function formatDurationMinutes(durationTextOrMillis: unknown): string {
  if (typeof durationTextOrMillis === 'number' && Number.isFinite(durationTextOrMillis)) {
    const mins = Math.max(1, Math.round(durationTextOrMillis / 60000));
    if (mins < 60) return `${mins} min`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
  }
  return 'Route Ready';
}

function RouteRenderer({
  origin,
  destination,
  travelMode,
  onRouteSummary,
}: {
  origin: LatLngPoint | null;
  destination: LatLngPoint | null;
  travelMode: TravelModeOption;
  onRouteSummary: (summary: {
    distanceKm: string;
    durationLabel: string;
    error: string | null;
  } | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibLike | null;
  const polylinesRef = useRef<PolylineLike[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const originLat = origin?.lat ?? null;
  const originLng = origin?.lng ?? null;
  const destLat = destination?.lat ?? null;
  const destLng = destination?.lng ?? null;

  useEffect(() => {
    if (
      !routesLib ||
      !map ||
      originLat === null ||
      originLng === null ||
      destLat === null ||
      destLng === null
    ) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originLat},${originLng}->${destLat},${destLng}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          onRouteSummary({
            distanceKm: '—',
            durationLabel: 'No direct route found',
            error: 'No drivable route was found between these two points.',
          });
          return;
        }

        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#B08639',
            strokeOpacity: 0.95,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (route.viewport) {
          (map as unknown as { fitBounds: (b: unknown) => void }).fitBounds(route.viewport);
        }

        const km =
          typeof route.distanceMeters === 'number'
            ? `${(route.distanceMeters / 1000).toFixed(1)} km`
            : '—';
        onRouteSummary({
          distanceKm: km,
          durationLabel: formatDurationMinutes(route.durationMillis),
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        onRouteSummary({
          distanceKm: '—',
          durationLabel: 'Unavailable',
          error:
            err instanceof Error
              ? err.message
              : 'Unable to calculate live route directions.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng, travelMode, onRouteSummary]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function ChamberMarkerPin({
  place,
  selected,
  onSelect,
}: {
  place: ResolvedPlace;
  selected: boolean;
  onSelect: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(selected);

  useEffect(() => {
    if (selected) {
      setInfoOpen(true);
    }
  }, [selected]);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.location}
        title={place.label}
        zIndex={selected ? 1000 : 100}
        onClick={() => {
          onSelect();
          setInfoOpen(true);
        }}
      >
        <Pin
          background={selected ? '#B08639' : '#0F172A'}
          borderColor={selected ? '#0F172A' : '#D4AF6A'}
          glyphColor="#FFFFFF"
        />
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setInfoOpen(false)}>
          <div className="p-1 max-w-[240px] space-y-1 text-[#0F172A]">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#9A732E]">
              {place.key === 'high_court'
                ? 'Court Chamber'
                : CHAMBER_ADDRESSES.officeChamber.shortName}
            </div>
            <div className="font-serif text-sm font-semibold">{place.label}</div>
            <div className="text-xs text-slate-600">{place.formattedAddress}</div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function InteractiveChamberMapInner() {
  const map = useMap();
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibLike | null;
  const apiStatus = useApiLoadingStatus();

  const [placesMap, setPlacesMap] = useState<Record<string, ResolvedPlace>>({});
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [activeDestKey, setActiveDestKey] = useState<'high_court' | 'office_chamber'>('high_court');

  const [originQuery, setOriginQuery] = useState('');
  const [suggestions, setSuggestions] = useState<AutocompleteCandidate[]>([]);
  const [originPlace, setOriginPlace] = useState<{
    label: string;
    location: LatLngPoint;
  } | null>(null);
  const [travelMode, setTravelMode] = useState<TravelModeOption>('DRIVING');
  const [routeSummary, setRouteSummary] = useState<{
    distanceKm: string;
    durationLabel: string;
    error: string | null;
  } | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  const placesFetchedRef = useRef(false);
  const sessionTokenRef = useRef<unknown>(null);
  const lastAutocompleteErrorKeyRef = useRef<string | null>(null);

  // Dynamically resolve Chamber No. 4 & Naini Chamber coordinates via Places Text Search
  useEffect(() => {
    if (!placesLib || placesFetchedRef.current) return;
    placesFetchedRef.current = true;
    let cancelled = false;

    async function loadChamberLocations() {
      if (!placesLib) return;
      try {
        const results: Record<string, ResolvedPlace> = {};
        for (const target of CHAMBER_SEARCH_TARGETS) {
          const { places } = await placesLib.Place.searchByText({
            textQuery: target.query,
            fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI'],
            maxResultCount: 1,
          });
          const match = places?.[0];
          if (match?.location) {
            results[target.key] = {
              key: target.key,
              label: target.label,
              subtitle: target.subtitle,
              query: target.query,
              displayName: match.displayName || target.label,
              formattedAddress: match.formattedAddress || target.query,
              location: {
                lat: match.location.lat(),
                lng: match.location.lng(),
              },
              googleMapsUri: match.googleMapsURI || undefined,
            };
          }
        }
        if (!cancelled) {
          setPlacesMap(results);
        }
      } catch (err) {
        if (!cancelled) {
          setPlacesError(
            err instanceof Error
              ? err.message
              : 'Could not load chamber locations from Google Places.',
          );
        }
      }
    }

    void loadChamberLocations();
    return () => {
      cancelled = true;
    };
  }, [placesLib]);

  const activeDest = placesMap[activeDestKey] ?? placesMap.high_court ?? null;

  // Pan map when user switches target between High Court Chamber & Naini Chamber
  useEffect(() => {
    if (!map || !activeDest) return;
    map.panTo(activeDest.location);
    if (!originPlace) {
      map.setZoom(14);
    }
  }, [map, activeDest, originPlace]);

  // Debounced Places Autocomplete for client starting point
  useEffect(() => {
    if (!placesLib) return;
    const trimmed = originQuery.trim();
    if (trimmed.length < 3 || lastAutocompleteErrorKeyRef.current === trimmed) {
      setSuggestions([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: sessionTokenRef.current,
            includedRegionCodes: ['in'],
          });

        const parsed: AutocompleteCandidate[] = [];
        for (const item of raw || []) {
          const pred = item.placePrediction;
          if (pred?.placeId) {
            parsed.push({
              placeId: pred.placeId,
              mainText: pred.mainText?.text || pred.text?.text || '',
              secondaryText: pred.secondaryText?.text || '',
              placePrediction: pred,
            });
          }
        }
        setSuggestions(parsed.slice(0, 5));
      } catch {
        lastAutocompleteErrorKeyRef.current = trimmed;
        setSuggestions([]);
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [placesLib, originQuery]);

  const handleSelectSuggestion = useCallback(async (candidate: AutocompleteCandidate) => {
    setSuggestions([]);
    setGeoError(null);
    try {
      const place = candidate.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      if (place.location) {
        setOriginPlace({
          label: place.formattedAddress || candidate.mainText,
          location: {
            lat: place.location.lat(),
            lng: place.location.lng(),
          },
        });
        setOriginQuery(candidate.mainText);
        sessionTokenRef.current = null;
      }
    } catch {
      setGeoError('Unable to resolve coordinates for the selected address.');
    }
  }, []);

  function handleUseMyLocation() {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOriginPlace({
          label: 'Current GPS Location',
          location: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          },
        });
        setOriginQuery('Current GPS Location');
      },
      () => {
        setGeoError('Location permission denied. Type a landmark, station, or city above.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  const handleRouteSummary = useCallback(
    (
      summary: {
        distanceKm: string;
        durationLabel: string;
        error: string | null;
      } | null,
    ) => {
      setRouteSummary(summary);
    },
    [],
  );

  const placesList = Object.values(placesMap);
  const failedMapsLoad =
    apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div className="bg-white border border-slate-200 shadow-sm">
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Route & Location Controls */}
        <div className="lg:col-span-5 p-6 sm:p-8 border-b lg:border-b-0 lg:border-r border-slate-200 space-y-6">
          <div>
            <p className="text-xs font-mono uppercase tracking-widest text-[#9A732E]">
              Google Maps Directions & Locator
            </p>
            <h2 className="font-serif text-2xl font-semibold text-[#0F172A] mt-1">
              Navigate to {CHAMBER_ADDRESSES.highCourtChamber.shortName} or{' '}
              {CHAMBER_ADDRESSES.officeChamber.shortName}
            </h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Select either Prayagraj destination and enter your starting station, locality, or GPS location to compute a live door-to-door route.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
            {CHAMBER_SEARCH_TARGETS.map((target) => {
              const resolved = placesMap[target.key];
              const isSelected = activeDestKey === target.key;
              return (
                <button
                  key={target.key}
                  type="button"
                  onClick={() => setActiveDestKey(target.key)}
                  className={`p-3.5 text-left border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#0F172A] bg-slate-50'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#B08639] shrink-0" />
                      {target.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {resolved?.formattedAddress || target.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Starting Point Autocomplete */}
          <div className="space-y-2.5 relative">
            <label className="block text-xs font-medium text-slate-700">
              Your Starting Point (Optional for Live Route)
              <div className="mt-1.5 flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={originQuery}
                    onChange={(e) => {
                      setOriginQuery(e.target.value);
                      if (!e.target.value.trim()) {
                        setOriginPlace(null);
                        setRouteSummary(null);
                      }
                    }}
                    placeholder="e.g. Prayagraj Junction, Civil Lines..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-[#F7F8FA] border border-slate-300 focus:outline-none focus:border-[#0F172A]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  title="Use my current GPS location"
                  className="px-3 py-2 border border-slate-300 bg-white text-xs font-medium text-[#0F172A] hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Compass className="w-3.5 h-3.5 text-[#B08639]" />
                  GPS
                </button>
              </div>
            </label>

            {suggestions.length > 0 && (
              <ul className="border border-slate-300 bg-white divide-y divide-slate-200 shadow-lg z-20">
                {suggestions.map((s) => (
                  <li key={s.placeId}>
                    <button
                      type="button"
                      onClick={() => void handleSelectSuggestion(s)}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="text-xs font-medium text-[#0F172A]">{s.mainText}</div>
                      {s.secondaryText && (
                        <div className="text-[11px] text-slate-500">{s.secondaryText}</div>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center gap-2 pt-1">
              {(['DRIVING', 'TWO_WHEELER', 'WALKING'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTravelMode(mode)}
                  className={`px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                    travelMode === mode
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {mode === 'TWO_WHEELER'
                    ? 'Two-Wheeler'
                    : mode === 'WALKING'
                      ? 'Walk'
                      : 'Car / Auto'}
                </button>
              ))}
            </div>
          </div>

          {geoError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {geoError}
            </div>
          )}

          {placesError && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {placesError}
            </div>
          )}

          {routeSummary && (
            <div className="p-4 bg-[#F7F8FA] border border-slate-200 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#9A732E]">
                <RouteIcon className="w-3.5 h-3.5" />
                <span>Computed Route Summary</span>
              </div>
              {routeSummary.error ? (
                <p className="text-xs text-rose-700">{routeSummary.error}</p>
              ) : (
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-mono text-lg font-semibold tabular-nums text-[#0F172A]">
                    {routeSummary.distanceKm}
                  </span>
                  <span className="text-xs font-medium text-slate-700 tabular-nums">
                    Approx. {routeSummary.durationLabel}
                  </span>
                </div>
              )}
            </div>
          )}

          {activeDest && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 text-xs">
              <span className="text-slate-500">Open turn-by-turn navigation</span>
              <a
                href={
                  activeDest.googleMapsUri ||
                  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                    activeDest.formattedAddress,
                  )}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-[#0F172A] hover:text-[#9A732E]"
              >
                <Navigation className="w-3.5 h-3.5 text-[#B08639]" />
                Launch Google Maps
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>

        {/* Live Google Map Canvas */}
        <div className="lg:col-span-7 relative h-[460px] bg-slate-100">
          {failedMapsLoad ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-[#B08639]" />
              <p className="font-serif text-xl font-semibold text-[#0F172A]">
                Google Map Preview Temporarily Unavailable
              </p>
              <p className="text-xs text-slate-600 max-w-sm">
                Use the direct {CHAMBER_ADDRESSES.highCourtChamber.shortName} or{' '}
                {CHAMBER_ADDRESSES.officeChamber.name} directions links alongside to navigate immediately.
              </p>
            </div>
          ) : (
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={{ lat: 25.448, lng: 81.835 }}
              defaultZoom={13}
              gestureHandling="cooperative"
              internalUsageAttributionIds={ATTRIBUTION_IDS}
              className="w-full h-full"
            >
              {placesList.map((place) => (
                <ChamberMarkerPin
                  key={place.key}
                  place={place}
                  selected={place.key === activeDestKey}
                  onSelect={() => setActiveDestKey(place.key)}
                />
              ))}

              {originPlace && (
                <AdvancedMarker position={originPlace.location} title={originPlace.label}>
                  <Pin background="#059669" borderColor="#065F46" glyphColor="#FFFFFF" />
                </AdvancedMarker>
              )}

              <RouteRenderer
                origin={originPlace?.location ?? null}
                destination={activeDest?.location ?? null}
                travelMode={travelMode}
                onRouteSummary={handleRouteSummary}
              />
            </GoogleMap>
          )}
        </div>
      </div>
    </div>
  );
}

export function ChamberMapSection() {
  if (!MAPS_API_KEY) {
    return (
      <div className="bg-white border border-slate-200 p-8 text-sm text-slate-600">
        Interactive Google Maps navigation requires <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to be configured.
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['places', 'routes', 'marker']}
      language="en"
      region="IN"
    >
      <InteractiveChamberMapInner />
    </APIProvider>
  );
}
