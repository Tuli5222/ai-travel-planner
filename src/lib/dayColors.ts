const DAY_PALETTE = [
  "#0369A1", // Sky Cobalt (Day 1)
  "#0F766E", // Deep Teal (Day 2)
  "#B45309", // Warm Ochre (Day 3)
  "#7C3AED", // Violet (Day 4)
  "#BE123C", // Crimson Rose (Day 5)
  "#15803D", // Forest Green (Day 6)
  "#1D4ED8", // Royal Blue (Day 7)
  "#C2410C", // Burnt Sienna (Day 8)
  "#4338CA", // Indigo (Day 9)
  "#047857", // Emerald (Day 10)
  "#9D174D", // Berry (Day 11)
  "#334155", // Slate Ink (Day 12)
  "#A16207", // Brass (Day 13)
  "#0E7490", // Cyan Slate (Day 14)
];

export function colorForDay(day: number): string {
  const index = Math.max(0, day - 1) % DAY_PALETTE.length;
  return DAY_PALETTE[index];
}
