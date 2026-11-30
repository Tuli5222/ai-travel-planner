import { useEffect, useState } from "react";
import {
  Loader2,
  Map as MapIcon,
  List,
  Trash2,
  ArrowUpRight,
  Compass,
  Bookmark,
} from "lucide-react";
import Itinerary from "./components/Itinerary";
import TripMap from "./components/TripMap";
import { deleteTrip, loadTrips, saveTrip } from "./lib/savedTrips";
import { getDayStops, normalizePlan } from "./lib/normalizePlan";
import type { Pace, Plan, SavedTrip, StagedRefinement } from "./types";

type View = "plan" | "saved";
type MobilePane = "itinerary" | "map";

const PRESETS: Array<{
  destination: string;
  budget: string;
  days: string;
  pace: Pace;
  preferences: string;
}> = [
  {
    destination: "Kyoto, Japan",
    budget: "850",
    days: "3",
    pace: "balanced",
    preferences: "Historic shrines, street food, quiet morning walks",
  },
  {
    destination: "Lisbon, Portugal",
    budget: "1100",
    days: "4",
    pace: "relaxed",
    preferences: "Slow mornings, viewpoints, seafood & pastries",
  },
  {
    destination: "Marrakech, Morocco",
    budget: "700",
    days: "3",
    pace: "balanced",
    preferences: "Souks, architecture, rooftop dinners",
  },
];

export default function App() {
  const [view, setView] = useState<View>("plan");
  const [mobilePane, setMobilePane] = useState<MobilePane>("itinerary");

  // Trip form state
  const [destination, setDestination] = useState("");
  const [budget, setBudget] = useState("");
  const [days, setDays] = useState("3");
  const [pace, setPace] = useState<Pace>("balanced");
  const [preferences, setPreferences] = useState("");

  // Active itinerary & history state
  const [plan, setPlan] = useState<Plan | null>(null);
  const [previousPlan, setPreviousPlan] = useState<Plan | null>(null);
  const [planBudget, setPlanBudget] = useState("");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const [selectedPlaceKey, setSelectedPlaceKey] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Refinement state
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState("");
  const [stagedRefinement, setStagedRefinement] =
    useState<StagedRefinement | null>(null);

  // Saved trips persisted in localStorage
  const [trips, setTrips] = useState<SavedTrip[]>([]);
  useEffect(() => {
    setTrips(loadTrips());
  }, []);

  async function requestPlan(
    dest: string,
    bud: string,
    dayCount: string,
    selectedPace: Pace,
    prefs: string
  ) {
    setLoading(true);
    setError("");
    setPlan(null);
    setPreviousPlan(null);
    setStagedRefinement(null);
    setRefineError("");
    setSavedId(null);
    setActiveDay(null);
    setSelectedPlaceKey(null);

    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: dest.trim(),
          budget: bud,
          days: dayCount,
          pace: selectedPace,
          preferences: prefs.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Something went wrong.");
      }
      if (!Array.isArray(data.days)) {
        throw new Error("Unexpected response format. Please try again.");
      }
      setPlan(normalizePlan(data as Plan));
      setPlanBudget(bud);
      setMobilePane("itinerary");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!destination.trim() || !budget) return;
    requestPlan(destination, budget, days, pace, preferences);
  }

  function handlePreset(preset: (typeof PRESETS)[number]) {
    setDestination(preset.destination);
    setBudget(preset.budget);
    setDays(preset.days);
    setPace(preset.pace);
    setPreferences(preset.preferences);
    requestPlan(
      preset.destination,
      preset.budget,
      preset.days,
      preset.pace,
      preset.preferences
    );
  }

  function handleSave() {
    if (!plan || savedId) return;
    const trip = saveTrip(plan, planBudget);
    setSavedId(trip.id);
    setTrips(loadTrips());
  }

  function handleOpen(trip: SavedTrip) {
    const normalized = normalizePlan(trip.plan);
    setDestination(normalized.destination);
    setBudget(trip.budget);
    setDays(String(normalized.days.length));
    setPace(normalized.pace || "balanced");
    setPlan(normalized);
    setPreviousPlan(null);
    setStagedRefinement(null);
    setRefineError("");
    setPlanBudget(trip.budget);
    setSavedId(trip.id);
    setActiveDay(null);
    setSelectedPlaceKey(null);
    setError("");
    setView("plan");
    setMobilePane("itinerary");
  }

  function handleDelete(id: string) {
    deleteTrip(id);
    setTrips(loadTrips());
    if (savedId === id) {
      setSavedId(null);
    }
  }

  function handleNewTrip() {
    setView("plan");
    setPlan(null);
    setPreviousPlan(null);
    setStagedRefinement(null);
    setRefineError("");
    setSavedId(null);
    setActiveDay(null);
    setSelectedPlaceKey(null);
    setError("");
    setDestination("");
    setBudget("");
    setDays("3");
    setPace("balanced");
    setPreferences("");
    setMobilePane("itinerary");
  }

  function handleFocusPlace(day: number, key: string) {
    setActiveDay(day);
    setSelectedPlaceKey(key);
    setMobilePane("map");
  }

  function handleToggleLock(dayNum: number, stopId: string) {
    if (!plan) return;
    setPlan({
      ...plan,
      days: plan.days.map((d) => {
        if (d.day !== dayNum) return d;
        const stops = getDayStops(d).map((s) =>
          s.id === stopId ? { ...s, locked: !s.locked } : s
        );
        return { ...d, stops, places: stops.map((s) => s.name) };
      }),
    });
    setSavedId(null);
  }

  function handleMoveStop(dayNum: number, stopIndex: number, direction: -1 | 1) {
    if (!plan) return;
    const targetIndex = stopIndex + direction;
    setPreviousPlan(plan);
    setPlan({
      ...plan,
      days: plan.days.map((d) => {
        if (d.day !== dayNum) return d;
        const stops = [...getDayStops(d)];
        if (targetIndex < 0 || targetIndex >= stops.length) return d;
        const [moved] = stops.splice(stopIndex, 1);
        stops.splice(targetIndex, 0, moved);
        const reordered = stops.map((s, idx) => ({
          ...s,
          travelFromPrev:
            idx === 0
              ? ""
              : s.travelFromPrev || "Short walk / transit from previous stop",
        }));
        return {
          ...d,
          stops: reordered,
          places: reordered.map((s) => s.name),
        };
      }),
    });
    setSavedId(null);
  }

  async function handleRefine(instruction: string) {
    if (!plan) return;
    setRefining(true);
    setRefineError("");
    try {
      const res = await fetch("/api/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan,
          budget: planBudget,
          instruction,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Could not adjust itinerary.");
      }
      setStagedRefinement({
        instruction,
        changeSummary: data.changeSummary || "Updated your itinerary.",
        proposedPlan: normalizePlan(data.plan as Plan),
      });
    } catch (err) {
      setRefineError(
        err instanceof Error ? err.message : "Could not adjust itinerary."
      );
    } finally {
      setRefining(false);
    }
  }

  function handleAcceptRefinement() {
    if (!stagedRefinement || !plan) return;
    setPreviousPlan(plan);
    setPlan(stagedRefinement.proposedPlan);
    setStagedRefinement(null);
    setSavedId(null);
  }

  function handleDiscardRefinement() {
    setStagedRefinement(null);
  }

  function handleUndo() {
    if (!previousPlan) return;
    setPlan(previousPlan);
    setPreviousPlan(null);
    setSavedId(null);
  }

  const mapPlan = stagedRefinement ? stagedRefinement.proposedPlan : plan;

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900">
      {/* Top Navigation Bar */}
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur-sm lg:sticky lg:top-0 lg:z-30">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setView("plan");
              setMobilePane("itinerary");
            }}
            className="whitespace-nowrap shrink-0 text-left text-base font-bold tracking-tight text-slate-900 sm:text-lg"
          >
            AI Travel Planner
          </button>

          <nav className="hidden items-center gap-6 lg:flex" aria-label="Primary">
            <button
              type="button"
              onClick={() => setView("plan")}
              className={`min-h-[44px] whitespace-nowrap shrink-0 border-b-2 px-1 text-sm font-medium transition-colors ${
                view === "plan"
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              Plan Trip
            </button>
            <button
              type="button"
              onClick={() => setView("saved")}
              className={`min-h-[44px] whitespace-nowrap shrink-0 border-b-2 px-1 text-sm font-medium transition-colors tabular-nums ${
                view === "saved"
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              Saved Trips ({trips.length})
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleNewTrip}
              className="inline-flex min-h-[40px] touch-manipulation items-center justify-center whitespace-nowrap rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 sm:px-4 sm:text-sm"
            >
              New Trip
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 sm:pt-6 lg:pb-10 lg:pt-8">
        {view === "plan" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
            {/* Left Column: Planner Form & Day-by-Day Itinerary */}
            <section
              className={`flex flex-col gap-5 sm:gap-6 lg:col-span-5 ${
                mobilePane === "map" ? "hidden lg:flex" : "flex"
              }`}
            >
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
                <div className="mb-5 space-y-1">
                  <h1
                    className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
                    style={{ textWrap: "balance" }}
                  >
                    Build your day-by-day itinerary
                  </h1>
                  <p className="text-sm text-slate-600">
                    Describe your destination, budget, and pace to generate clustered stops with transit times and an interactive map.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                    <span>Destination</span>
                    <input
                      className="h-11 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/20 sm:text-sm"
                      placeholder="e.g. Kyoto, Japan"
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      maxLength={100}
                      autoComplete="off"
                      required
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                      <span>Budget (USD)</span>
                      <input
                        className="h-11 rounded-lg border border-slate-200 bg-slate-50 px-3.5 font-mono text-base tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/20 sm:text-sm"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        placeholder="800"
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                        required
                      />
                    </label>

                    <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                      <span>Days (1–14)</span>
                      <input
                        className="h-11 rounded-lg border border-slate-200 bg-slate-50 px-3.5 font-mono text-base tabular-nums text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/20 sm:text-sm"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="14"
                        value={days}
                        onChange={(e) => setDays(e.target.value)}
                        required
                      />
                    </label>
                  </div>

                  {/* Pace Selector */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium text-slate-700">Pace</span>
                    <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                      {(["relaxed", "balanced", "packed"] as Pace[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPace(p)}
                          className={`min-h-[38px] touch-manipulation rounded-md text-xs font-medium capitalize transition-colors ${
                            pace === p
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Optional Vibe / Preferences Prompt */}
                  <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                    <span>Trip vibe &amp; interests (optional)</span>
                    <input
                      className="h-11 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/20 sm:text-sm"
                      placeholder="e.g. Local markets, walkable neighborhoods, coffee"
                      value={preferences}
                      onChange={(e) => setPreferences(e.target.value)}
                      maxLength={300}
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    className="mt-1 inline-flex h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 sm:h-11"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Planning itinerary...</span>
                      </>
                    ) : (
                      <span>Plan my trip</span>
                    )}
                  </button>
                </form>

                {!plan && !loading && (
                  <div className="mt-5 border-t border-slate-100 pt-4">
                    <p className="mb-2.5 text-xs font-medium text-slate-500">
                      Try an example route
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {PRESETS.map((preset) => (
                        <button
                          key={preset.destination}
                          type="button"
                          onClick={() => handlePreset(preset)}
                          className="inline-flex min-h-[40px] touch-manipulation items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
                        >
                          {preset.destination} · ${preset.budget} · {preset.days}d
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800"
                >
                  {error}
                </div>
              )}

              {loading && (
                <div className="space-y-4" aria-busy="true" aria-label="Generating trip plan">
                  <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white p-5">
                    <div className="h-5 w-44 rounded bg-slate-200" />
                    <div className="mt-3 h-4 w-64 rounded bg-slate-100" />
                  </div>
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white p-5"
                    >
                      <div className="h-4 w-40 rounded bg-slate-200" />
                      <div className="mt-4 space-y-2.5">
                        <div className="h-3.5 w-full rounded bg-slate-100" />
                        <div className="h-3.5 w-5/6 rounded bg-slate-100" />
                        <div className="h-3.5 w-4/6 rounded bg-slate-100" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {plan && !loading && (
                <Itinerary
                  plan={plan}
                  budget={planBudget}
                  savedId={savedId}
                  onSave={handleSave}
                  activeDay={activeDay}
                  onSelectDay={(d) => {
                    setActiveDay(d);
                    setSelectedPlaceKey(null);
                  }}
                  selectedPlaceKey={selectedPlaceKey}
                  onFocusPlace={handleFocusPlace}
                  onOpenMap={() => setMobilePane("map")}
                  onToggleLock={handleToggleLock}
                  onMoveStop={handleMoveStop}
                  onRefine={handleRefine}
                  refining={refining}
                  refineError={refineError}
                  stagedRefinement={stagedRefinement}
                  onAcceptRefinement={handleAcceptRefinement}
                  onDiscardRefinement={handleDiscardRefinement}
                  canUndo={previousPlan !== null}
                  onUndo={handleUndo}
                />
              )}
            </section>

            {/* Right Column: Interactive Leaflet + OpenStreetMap Workspace */}
            <section
              className={`lg:col-span-7 lg:sticky lg:top-20 lg:h-[calc(100vh-7rem)] ${
                mobilePane === "itinerary"
                  ? "hidden lg:block"
                  : "block h-[calc(100dvh-10.5rem)] min-h-[420px]"
              }`}
            >
              <TripMap
                plan={mapPlan}
                activeDay={activeDay}
                onSelectDay={setActiveDay}
                selectedPlaceKey={selectedPlaceKey}
                onSelectPlaceKey={setSelectedPlaceKey}
                invalidateSignal={`${view}-${mobilePane}-${mapPlan?.destination ?? "empty"}`}
              />
            </section>
          </div>
        )}

        {view === "saved" && (
          <section className="mx-auto max-w-4xl space-y-5 sm:space-y-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                  Saved trips
                </h1>
                <p className="text-sm text-slate-600">
                  Trips saved locally in your browser. Open any trip to view its daily stops, companion mode, and map routes.
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {trips.length} {trips.length === 1 ? "saved itinerary" : "saved itineraries"}
              </span>
            </div>

            {trips.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                  <Compass className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  No saved trips yet
                </h2>
                <p className="mt-1 max-w-sm text-sm text-slate-600">
                  Generate a day-by-day itinerary and click &ldquo;Save trip&rdquo; to keep it here for offline reference.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setView("plan");
                    setMobilePane("itinerary");
                  }}
                  className="mt-5 inline-flex min-h-[44px] touch-manipulation items-center justify-center rounded-lg bg-slate-900 px-5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                >
                  Plan your first trip
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {trips.map((trip) => {
                  const totalCost = trip.plan.days.reduce(
                    (sum, d) => sum + (Number(d.estimatedCostUSD) || 0),
                    0
                  );
                  return (
                    <article
                      key={trip.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5"
                    >
                      <div className="space-y-1.5">
                        <h2 className="text-lg font-semibold text-slate-900">
                          {trip.plan.destination}
                        </h2>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {trip.plan.days.length} {trip.plan.days.length === 1 ? "day" : "days"} · Budget ${Number(trip.budget).toLocaleString()} · Est. ${totalCost.toLocaleString()}
                        </p>
                        <p className="text-xs text-slate-400 tabular-nums">
                          Saved {new Date(trip.savedAt).toLocaleDateString()}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 border-t border-slate-100 pt-4">
                        <button
                          type="button"
                          onClick={() => handleOpen(trip)}
                          className="inline-flex min-h-[44px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                        >
                          <span>Open trip</span>
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(trip.id)}
                          aria-label={`Delete ${trip.plan.destination}`}
                          className="inline-flex min-h-[44px] min-w-[44px] touch-manipulation items-center justify-center rounded-lg border border-slate-200 px-3 text-sm font-medium text-red-600 transition-colors hover:border-red-200 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (< 1024px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="grid h-14 grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setView("plan");
              setMobilePane("itinerary");
            }}
            className={`flex touch-manipulation flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              view === "plan" && mobilePane === "itinerary"
                ? "text-sky-700"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <List className="h-5 w-5" aria-hidden="true" />
            <span>{plan ? "Itinerary" : "Plan"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView("plan");
              setMobilePane("map");
            }}
            className={`flex touch-manipulation flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              view === "plan" && mobilePane === "map"
                ? "text-sky-700"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <MapIcon className="h-5 w-5" aria-hidden="true" />
            <span>Map</span>
          </button>

          <button
            type="button"
            onClick={() => setView("saved")}
            className={`flex touch-manipulation flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors tabular-nums ${
              view === "saved"
                ? "text-sky-700"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <Bookmark className="h-5 w-5" aria-hidden="true" />
            <span>Saved ({trips.length})</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
