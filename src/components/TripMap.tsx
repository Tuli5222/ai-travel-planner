import { useEffect, useMemo, useRef, useState } from "react";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import { Search, MapPin, X, Loader2, ExternalLink } from "lucide-react";
import type { Plan, PlaceMarker, SearchResultPin } from "../types";
import { geocodePlace } from "../lib/nominatim";
import { colorForDay } from "../lib/dayColors";
import { getDayStops } from "../lib/normalizePlan";

// Self-contained inline SVG default marker icon so bundlers never lose assets
const defaultSvgIcon = L.icon({
  iconUrl:
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 28 36"><path d="M14 0C6.27 0 0 6.27 0 14c0 9.8 14 22 14 22s14-12.2 14-22C28 6.27 21.73 0 14 0z" fill="#0F172A" stroke="#FFFFFF" stroke-width="2"/><circle cx="14" cy="14" r="5" fill="#FFFFFF"/></svg>`
    ),
  iconSize: [28, 36],
  iconAnchor: [14, 36],
  popupAnchor: [0, -32],
});

L.Marker.prototype.options.icon = defaultSvgIcon;

function createDayPinIcon(day: number, order: number, isSelected: boolean): L.DivIcon {
  const bg = colorForDay(day);
  const scale = isSelected ? "transform: scale(1.2);" : "";
  const ring = isSelected
    ? "box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.35), 0 4px 10px rgba(15, 23, 42, 0.28);"
    : "box-shadow: 0 3px 8px rgba(15, 23, 42, 0.24);";

  return L.divIcon({
    className: "custom-day-pin",
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2.5px solid #ffffff;color:#ffffff;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:center;transition:transform 150ms ease;${scale}${ring}">${order}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -16],
  });
}

const searchPinIcon = L.divIcon({
  className: "custom-day-pin",
  html: `<div style="width:32px;height:32px;border-radius:9999px;background:#0F172A;border:2.5px solid #FFFFFF;color:#FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(15,23,42,0.32);"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
  popupAnchor: [0, -18],
});

function MapViewportController({
  positions,
  focusPosition,
  fallbackCenter,
  invalidateSignal,
}: {
  positions: [number, number][];
  focusPosition: [number, number] | null;
  fallbackCenter: [number, number] | null;
  invalidateSignal?: string | boolean;
}) {
  const map = useMap();

  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 80);
    return () => clearTimeout(timer);
  }, [map, invalidateSignal]);

  useEffect(() => {
    if (focusPosition) {
      map.flyTo(focusPosition, Math.max(map.getZoom(), 14), { duration: 0.45 });
    }
  }, [map, focusPosition]);

  useEffect(() => {
    if (positions.length === 0) {
      if (fallbackCenter) {
        map.setView(fallbackCenter, 12);
      }
      return;
    }
    if (positions.length === 1) {
      map.setView(positions[0], 14);
      return;
    }
    const bounds = L.latLngBounds(positions);
    map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
  }, [map, positions, fallbackCenter]);

  return null;
}

export default function TripMap({
  plan,
  activeDay,
  onSelectDay,
  selectedPlaceKey,
  onSelectPlaceKey,
  invalidateSignal,
}: {
  plan: Plan | null;
  activeDay: number | null;
  onSelectDay: (day: number | null) => void;
  selectedPlaceKey: string | null;
  onSelectPlaceKey: (key: string | null) => void;
  invalidateSignal?: string | boolean;
}) {
  const [markers, setMarkers] = useState<PlaceMarker[]>([]);
  const [destinationCenter, setDestinationCenter] = useState<[number, number] | null>(null);
  const [destinationBox, setDestinationBox] = useState<
    [number, number, number, number] | undefined
  >(undefined);
  const [geocodeProgress, setGeocodeProgress] = useState<{
    done: number;
    total: number;
    loading: boolean;
  }>({ done: 0, total: 0, loading: false });

  // Manual address / place search state (Nominatim submit-only)
  const [searchQuery, setSearchQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchPin, setSearchPin] = useState<SearchResultPin | null>(null);

  const markerRefs = useRef<Record<string, L.Marker | null>>({});

  useEffect(() => {
    if (!plan) {
      setMarkers([]);
      setDestinationCenter(null);
      setDestinationBox(undefined);
      setGeocodeProgress({ done: 0, total: 0, loading: false });
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const jobs = plan.days.flatMap((d) =>
      getDayStops(d).map((stop, idx) => ({
        key: stop.id,
        day: d.day,
        order: idx + 1,
        name: stop.name,
        category: stop.category,
        timeLabel: stop.timeLabel,
      }))
    );

    setMarkers([]);
    setGeocodeProgress({ done: 0, total: jobs.length, loading: jobs.length > 0 });

    (async () => {
      const destResult = await geocodePlace(plan.destination, {
        signal: controller.signal,
      });
      if (cancelled) return;

      const bbox = destResult?.boundingBox;
      if (destResult) {
        setDestinationCenter([destResult.lat, destResult.lng]);
        setDestinationBox(bbox);
      }

      for (let i = 0; i < jobs.length; i++) {
        if (cancelled) return;
        const job = jobs[i];

        let geo = await geocodePlace(`${job.name}, ${plan.destination}`, {
          boundingBox: bbox,
          signal: controller.signal,
        });

        if (!geo && !cancelled) {
          geo = await geocodePlace(job.name, {
            boundingBox: bbox,
            signal: controller.signal,
          });
        }

        if (cancelled) return;

        if (geo) {
          const nextMarker: PlaceMarker = {
            key: job.key,
            name: job.name,
            displayName: geo.displayName,
            category: job.category,
            timeLabel: job.timeLabel,
            day: job.day,
            order: job.order,
            lat: geo.lat,
            lng: geo.lng,
          };
          setMarkers((prev) => [...prev, nextMarker]);
        }

        setGeocodeProgress({
          done: i + 1,
          total: jobs.length,
          loading: i + 1 < jobs.length,
        });
      }

      if (!cancelled) {
        setGeocodeProgress({
          done: jobs.length,
          total: jobs.length,
          loading: false,
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [plan]);

  useEffect(() => {
    if (!selectedPlaceKey) return;
    const markerInstance = markerRefs.current[selectedPlaceKey];
    if (markerInstance) {
      markerInstance.openPopup();
    }
  }, [selectedPlaceKey, markers, activeDay]);

  async function handleAddressSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    setSearchLoading(true);
    setSearchError("");

    try {
      let result = await geocodePlace(
        plan ? `${q}, ${plan.destination}` : q,
        { boundingBox: destinationBox }
      );
      if (!result && plan) {
        result = await geocodePlace(q);
      }

      if (!result) {
        setSearchError(`No location found for "${q}". Try adding a city or street.`);
      } else {
        setSearchPin({
          query: q,
          displayName: result.displayName,
          lat: result.lat,
          lng: result.lng,
        });
      }
    } catch {
      setSearchError("Could not reach OpenStreetMap search right now.");
    } finally {
      setSearchLoading(false);
    }
  }

  const visibleMarkers = useMemo(
    () =>
      activeDay === null ? markers : markers.filter((m) => m.day === activeDay),
    [markers, activeDay]
  );

  const selectedMarker = useMemo(
    () => visibleMarkers.find((m) => m.key === selectedPlaceKey) ?? null,
    [visibleMarkers, selectedPlaceKey]
  );

  const focusPosition = useMemo<[number, number] | null>(() => {
    if (selectedMarker) return [selectedMarker.lat, selectedMarker.lng];
    if (searchPin) return [searchPin.lat, searchPin.lng];
    return null;
  }, [selectedMarker, searchPin]);

  const fitPositions = useMemo<[number, number][]>(() => {
    if (searchPin && visibleMarkers.length === 0) {
      return [[searchPin.lat, searchPin.lng]];
    }
    return visibleMarkers.map((m) => [m.lat, m.lng]);
  }, [visibleMarkers, searchPin]);

  const polylinesByDay = useMemo(() => {
    const groups = new Map<number, [number, number][]>();
    for (const m of visibleMarkers) {
      const list = groups.get(m.day) ?? [];
      list.push([m.lat, m.lng]);
      groups.set(m.day, list);
    }
    return Array.from(groups.entries()).filter(([, pts]) => pts.length >= 2);
  }, [visibleMarkers]);

  const dayNumbers = plan ? plan.days.map((d) => d.day) : [];
  const defaultCenter: [number, number] = [35.0116, 135.7681];

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Map Controls & Free Nominatim Address Search */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-white p-3.5 sm:p-4">
        <form onSubmit={handleAddressSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                plan
                  ? `Search an address or place near ${plan.destination}...`
                  : "Search any city, landmark, or address..."
              }
              aria-label="Search an address or place on the map"
              className="h-11 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/20 sm:text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={searchLoading || !searchQuery.trim()}
            className="inline-flex h-11 shrink-0 touch-manipulation items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {searchLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              "Search"
            )}
          </button>
        </form>

        {searchError && (
          <p className="text-xs font-medium text-red-600" role="alert">
            {searchError}
          </p>
        )}

        {searchPin && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <div className="flex min-w-0 items-center gap-2">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
              <span className="truncate font-medium text-slate-900">
                {searchPin.displayName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSearchPin(null)}
              aria-label="Clear search pin"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {dayNumbers.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => {
                onSelectDay(null);
                onSelectPlaceKey(null);
              }}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                activeDay === null
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              All days
            </button>
            {dayNumbers.map((dayNum) => (
              <button
                key={dayNum}
                type="button"
                onClick={() => {
                  onSelectDay(dayNum);
                  onSelectPlaceKey(null);
                }}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                  activeDay === dayNum
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: colorForDay(dayNum) }}
                  aria-hidden="true"
                />
                <span>Day {dayNum}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Leaflet Map Canvas */}
      <div className="relative min-h-[340px] flex-1 bg-slate-100 lg:min-h-[460px]">
        <MapContainer
          center={defaultCenter}
          zoom={plan ? 12 : 4}
          scrollWheelZoom={true}
          className="h-full w-full"
          style={{ height: "100%", width: "100%", minHeight: "340px" }}
        >
          <MapViewportController
            positions={fitPositions}
            focusPosition={focusPosition}
            fallbackCenter={destinationCenter}
            invalidateSignal={invalidateSignal}
          />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {polylinesByDay.map(([dayNum, pts]) => (
            <Polyline
              key={`route-${dayNum}`}
              positions={pts}
              pathOptions={{
                color: colorForDay(dayNum),
                weight: activeDay === dayNum ? 3.5 : 2,
                opacity: activeDay === dayNum ? 0.85 : 0.45,
                dashArray: "6 6",
              }}
            />
          ))}

          {visibleMarkers.map((m) => (
            <Marker
              key={m.key}
              position={[m.lat, m.lng]}
              icon={createDayPinIcon(m.day, m.order, selectedPlaceKey === m.key)}
              ref={(ref) => {
                markerRefs.current[m.key] = ref;
              }}
              eventHandlers={{
                click: () => onSelectPlaceKey(m.key),
              }}
            >
              <Popup>
                <div className="min-w-[180px] max-w-[240px] space-y-1 text-slate-900">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: colorForDay(m.day) }}
                      aria-hidden="true"
                    />
                    <span>
                      Day {m.day} · Stop {m.order}
                      {m.timeLabel ? ` · ${m.timeLabel}` : ""}
                    </span>
                  </div>
                  <p className="text-sm font-semibold leading-snug text-slate-900">
                    {m.name}
                  </p>
                  {m.category && (
                    <p className="text-xs font-medium text-slate-500">{m.category}</p>
                  )}
                  <p className="line-clamp-2 text-xs text-slate-500">
                    {m.displayName}
                  </p>
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${m.lat}&mlon=${m.lng}#map=16/${m.lat}/${m.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-sky-700 hover:underline"
                  >
                    <span>View on OpenStreetMap</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </Popup>
            </Marker>
          ))}

          {searchPin && (
            <Marker position={[searchPin.lat, searchPin.lng]} icon={searchPinIcon}>
              <Popup>
                <div className="min-w-[180px] max-w-[240px] space-y-1 text-slate-900">
                  <p className="text-xs font-medium text-sky-700">Search Result</p>
                  <p className="text-sm font-semibold leading-snug">{searchPin.query}</p>
                  <p className="text-xs text-slate-600">{searchPin.displayName}</p>
                  <p className="font-mono text-[11px] tabular-nums text-slate-400">
                    {searchPin.lat.toFixed(4)}, {searchPin.lng.toFixed(4)}
                  </p>
                </div>
              </Popup>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* Footer Status Line */}
      <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
        {plan ? (
          <div className="flex items-center gap-2">
            {geocodeProgress.loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" aria-hidden="true" />
                <span className="tabular-nums">
                  Pinning stops on map ({geocodeProgress.done} of {geocodeProgress.total})...
                </span>
              </>
            ) : markers.length > 0 ? (
              <span className="tabular-nums">
                {visibleMarkers.length} {visibleMarkers.length === 1 ? "stop" : "stops"} shown
                {activeDay !== null ? ` for Day ${activeDay}` : ""}
              </span>
            ) : (
              <span>No stops could be geocoded for this itinerary.</span>
            )}
          </div>
        ) : (
          <span>Search any destination or generate an itinerary to plot stops.</span>
        )}
        <span className="hidden shrink-0 text-slate-400 sm:inline">
          OpenStreetMap · Nominatim
        </span>
      </div>
    </div>
  );
}
