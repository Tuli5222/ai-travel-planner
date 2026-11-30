import type { Day, ItineraryStop, Plan } from "../types";

function makeStopId(day: number, idx: number, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 20);
  return `d${day}-s${idx}-${slug || "stop"}`;
}

export function getDayStops(day: Day): ItineraryStop[] {
  if (Array.isArray(day.stops) && day.stops.length > 0) {
    return day.stops.map((s, idx) => ({
      ...s,
      id: s.id || makeStopId(day.day, idx + 1, s.name),
      estimatedCostUSD: Number(s.estimatedCostUSD) || 0,
    }));
  }

  // Fallback for legacy morning/afternoon/evening plans
  const legacyPlaces = Array.isArray(day.places) ? day.places : [];
  const slots: Array<{
    timeOfDay: "Morning" | "Afternoon" | "Evening";
    timeLabel: string;
    text?: string;
  }> = [
    { timeOfDay: "Morning", timeLabel: "09:30 AM", text: day.morning },
    { timeOfDay: "Afternoon", timeLabel: "02:00 PM", text: day.afternoon },
    { timeOfDay: "Evening", timeLabel: "07:00 PM", text: day.evening },
  ];

  const activeSlots = slots.filter((s) => Boolean(s.text));
  const count = Math.max(activeSlots.length, legacyPlaces.length, 1);
  const perStopCost = Math.round((Number(day.estimatedCostUSD) || 0) / count);

  return activeSlots.map((slot, idx) => {
    const placeName = legacyPlaces[idx] || `${slot.timeOfDay} stop`;
    return {
      id: makeStopId(day.day, idx + 1, placeName),
      timeOfDay: slot.timeOfDay,
      timeLabel: slot.timeLabel,
      name: placeName,
      category: "Highlight",
      description: slot.text || "",
      whyThis: "Scheduled to fit your overall daily pacing and budget.",
      travelFromPrev: idx === 0 ? undefined : "15 min local transit",
      estimatedCostUSD: perStopCost,
      locked: false,
    };
  });
}

export function normalizePlan(raw: Plan): Plan {
  return {
    destination: raw.destination,
    pace: raw.pace || "balanced",
    tips: Array.isArray(raw.tips) ? raw.tips : [],
    days: (raw.days || []).map((day) => {
      const stops = getDayStops(day);
      const summedCost = stops.reduce(
        (sum, s) => sum + (Number(s.estimatedCostUSD) || 0),
        0
      );
      return {
        ...day,
        stops,
        places: stops.map((s) => s.name),
        estimatedCostUSD:
          Number(day.estimatedCostUSD) > 0 ? Number(day.estimatedCostUSD) : summedCost,
      };
    }),
  };
}
