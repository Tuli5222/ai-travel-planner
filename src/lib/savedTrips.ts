import type { Plan, SavedTrip } from "../types";

const STORAGE_KEY = "ai_travel_planner_saved_trips_v1";

export function loadTrips(): SavedTrip[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedTrip =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.savedAt === "number" &&
        typeof item.budget === "string" &&
        Boolean(item.plan) &&
        typeof item.plan.destination === "string" &&
        Array.isArray(item.plan.days)
    );
  } catch {
    return [];
  }
}

export function saveTrip(plan: Plan, budget: string): SavedTrip {
  const existing = loadTrips();
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const trip: SavedTrip = {
    id,
    savedAt: Date.now(),
    budget,
    plan,
  };

  const next = [trip, ...existing];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return trip;
}

export function deleteTrip(id: string): void {
  const existing = loadTrips();
  const next = existing.filter((t) => t.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors cleanly
  }
}
