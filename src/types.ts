export type Pace = "relaxed" | "balanced" | "packed";

export type ItineraryStop = {
  id: string;
  timeOfDay: "Morning" | "Afternoon" | "Evening";
  timeLabel: string;
  name: string;
  category: string;
  description: string;
  whyThis: string;
  travelFromPrev?: string;
  estimatedCostUSD: number;
  locked?: boolean;
};

export type Day = {
  day: number;
  title: string;
  summary?: string;
  morning?: string;
  afternoon?: string;
  evening?: string;
  estimatedCostUSD: number;
  places?: string[];
  stops?: ItineraryStop[];
};

export type Plan = {
  destination: string;
  pace?: Pace;
  days: Day[];
  tips?: string[];
};

export type SavedTrip = {
  id: string;
  savedAt: number;
  budget: string;
  plan: Plan;
};

export type PlaceMarker = {
  key: string;
  name: string;
  displayName: string;
  category?: string;
  timeLabel?: string;
  day: number;
  order: number;
  lat: number;
  lng: number;
};

export type SearchResultPin = {
  query: string;
  displayName: string;
  lat: number;
  lng: number;
};

export type StagedRefinement = {
  instruction: string;
  changeSummary: string;
  proposedPlan: Plan;
};
