import { useState } from "react";
import {
  Check,
  MapPin,
  Bookmark,
  Map as MapIcon,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  Footprints,
  HelpCircle,
  Send,
  Loader2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { Plan, StagedRefinement } from "../types";
import { colorForDay } from "../lib/dayColors";
import { getDayStops } from "../lib/normalizePlan";

const QUICK_REFINEMENTS = [
  "Make Day 1 slower",
  "Lower dining costs",
  "Add a morning coffee stop",
];

export default function Itinerary({
  plan,
  budget,
  savedId,
  onSave,
  activeDay,
  onSelectDay,
  selectedPlaceKey,
  onFocusPlace,
  onOpenMap,
  onToggleLock,
  onMoveStop,
  onRefine,
  refining,
  refineError,
  stagedRefinement,
  onAcceptRefinement,
  onDiscardRefinement,
  canUndo,
  onUndo,
}: {
  plan: Plan;
  budget: string;
  savedId: string | null;
  onSave: () => void;
  activeDay: number | null;
  onSelectDay: (day: number | null) => void;
  selectedPlaceKey: string | null;
  onFocusPlace: (day: number, key: string) => void;
  onOpenMap?: () => void;
  onToggleLock: (dayNum: number, stopId: string) => void;
  onMoveStop: (dayNum: number, stopIndex: number, direction: -1 | 1) => void;
  onRefine: (instruction: string) => void;
  refining: boolean;
  refineError: string;
  stagedRefinement: StagedRefinement | null;
  onAcceptRefinement: () => void;
  onDiscardRefinement: () => void;
  canUndo: boolean;
  onUndo: () => void;
}) {
  const [companionMode, setCompanionMode] = useState(false);
  const [companionDayIndex, setCompanionDayIndex] = useState(0);
  const [expandedWhyId, setExpandedWhyId] = useState<string | null>(null);
  const [refineInput, setRefineInput] = useState("");

  const displayedPlan = stagedRefinement ? stagedRefinement.proposedPlan : plan;

  const totalEstimate = displayedPlan.days.reduce(
    (sum, d) => sum + (Number(d.estimatedCostUSD) || 0),
    0
  );
  const budgetNum = Number(budget) || 0;
  const overBudget = budgetNum > 0 && totalEstimate > budgetNum;
  const nearBudget =
    budgetNum > 0 && !overBudget && totalEstimate >= budgetNum * 0.9;

  const safeDayIndex = Math.min(
    companionDayIndex,
    Math.max(0, displayedPlan.days.length - 1)
  );
  const visibleDays = companionMode
    ? [displayedPlan.days[safeDayIndex]].filter(Boolean)
    : displayedPlan.days;

  function handleRefineSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = refineInput.trim();
    if (!trimmed || refining) return;
    onRefine(trimmed);
    setRefineInput("");
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Itinerary Header & Mode Switcher */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <h2
                className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
                style={{ textWrap: "balance" }}
              >
                {displayedPlan.destination}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                <span className="tabular-nums">
                  {displayedPlan.days.length}{" "}
                  {displayedPlan.days.length === 1 ? "day" : "days"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-xs font-medium tabular-nums text-slate-900 sm:text-sm">
                  ${totalEstimate.toLocaleString()} est.
                </span>
                {budgetNum > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      ${budgetNum.toLocaleString()} budget
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-medium ${
                        overBudget
                          ? "text-red-600"
                          : nearBudget
                            ? "text-amber-700"
                            : "text-emerald-700"
                      }`}
                    >
                      {overBudget
                        ? "Over budget"
                        : nearBudget
                          ? "Near budget"
                          : "Within budget"}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenMap && (
                <button
                  type="button"
                  onClick={onOpenMap}
                  className="inline-flex min-h-[44px] flex-1 touch-manipulation items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 lg:hidden"
                >
                  <MapIcon className="h-4 w-4" aria-hidden="true" />
                  <span>Map</span>
                </button>
              )}
              <button
                type="button"
                onClick={onSave}
                disabled={savedId !== null}
                className={`inline-flex min-h-[44px] flex-1 shrink-0 touch-manipulation items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-4 text-sm font-medium transition-colors sm:flex-initial ${
                  savedId
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
                }`}
              >
                {savedId ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="h-4 w-4" aria-hidden="true" />
                    <span>Save trip</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Overview vs Today Companion Toggle + Undo */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => {
                  setCompanionMode(false);
                  onSelectDay(null);
                }}
                className={`min-h-[36px] touch-manipulation whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors ${
                  !companionMode
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Full itinerary
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompanionMode(true);
                  const dayObj = displayedPlan.days[safeDayIndex];
                  if (dayObj) onSelectDay(dayObj.day);
                }}
                className={`min-h-[36px] touch-manipulation whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors ${
                  companionMode
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Today companion
              </button>
            </div>

            {canUndo && !stagedRefinement && (
              <button
                type="button"
                onClick={onUndo}
                className="inline-flex min-h-[36px] touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Undo last edit</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Conversational One-Message Refinement Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        {stagedRefinement ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-sky-700">
                Proposed update preview
              </p>
              <p className="text-sm text-slate-800">
                {stagedRefinement.changeSummary}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onAcceptRefinement}
                className="inline-flex min-h-[42px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Apply changes</span>
              </button>
              <button
                type="button"
                onClick={onDiscardRefinement}
                className="inline-flex min-h-[42px] touch-manipulation items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Discard
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <form onSubmit={handleRefineSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={refineInput}
                onChange={(e) => setRefineInput(e.target.value)}
                placeholder='Ask to tweak plan (e.g. "Make Day 2 slower")'
                aria-label="Refine itinerary with a natural-language request"
                className="h-11 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/20 sm:text-sm"
              />
              <button
                type="submit"
                disabled={refining || !refineInput.trim()}
                aria-label="Send itinerary adjustment"
                className="inline-flex h-11 shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {refining ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Adjust</span>
                  </>
                )}
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_REFINEMENTS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={refining}
                  onClick={() => onRefine(suggestion)}
                  className="min-h-[34px] touch-manipulation rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>

            {refineError && (
              <p className="text-xs font-medium text-red-600" role="alert">
                {refineError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Today Companion Day Navigator */}
      {companionMode && displayedPlan.days.length > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5">
          <button
            type="button"
            disabled={safeDayIndex === 0}
            onClick={() => {
              const nextIdx = Math.max(0, safeDayIndex - 1);
              setCompanionDayIndex(nextIdx);
              onSelectDay(displayedPlan.days[nextIdx].day);
            }}
            className="inline-flex min-h-[40px] touch-manipulation items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Prev day</span>
          </button>

          <span className="font-mono text-xs font-medium tabular-nums text-slate-700">
            Day {safeDayIndex + 1} of {displayedPlan.days.length}
          </span>

          <button
            type="button"
            disabled={safeDayIndex >= displayedPlan.days.length - 1}
            onClick={() => {
              const nextIdx = Math.min(displayedPlan.days.length - 1, safeDayIndex + 1);
              setCompanionDayIndex(nextIdx);
              onSelectDay(displayedPlan.days[nextIdx].day);
            }}
            className="inline-flex min-h-[40px] touch-manipulation items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <span>Next day</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Day-by-Day Structured Stops */}
      <div className="flex flex-col gap-4">
        {visibleDays.map((d) => {
          const isFocused = activeDay === d.day;
          const dayColor = colorForDay(d.day);
          const stops = getDayStops(d);

          return (
            <article
              key={d.day}
              className={`rounded-xl border bg-white transition-colors ${
                isFocused
                  ? "border-sky-600 ring-1 ring-sky-600/20"
                  : "border-slate-200"
              }`}
            >
              {/* Day Header */}
              <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectDay(isFocused ? null : d.day)}
                    className="flex min-h-[36px] touch-manipulation items-center gap-2.5 text-left"
                  >
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: dayColor }}
                      aria-hidden="true"
                    />
                    <h3 className="text-base font-semibold text-slate-900">
                      Day {d.day}: {d.title}
                    </h3>
                  </button>

                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    <span className="font-mono font-medium tabular-nums text-slate-800">
                      ${(Number(d.estimatedCostUSD) || 0).toLocaleString()}
                    </span>
                    {!companionMode && (
                      <button
                        type="button"
                        onClick={() => onSelectDay(isFocused ? null : d.day)}
                        className="touch-manipulation whitespace-nowrap font-medium text-sky-700 hover:underline"
                      >
                        {isFocused ? "All days" : "Focus map"}
                      </button>
                    )}
                  </div>
                </div>

                {d.summary && (
                  <p className="mt-1.5 text-sm text-slate-600">{d.summary}</p>
                )}
              </div>

              {/* Chronological Stops with Transit Metrics */}
              <div className="divide-y divide-slate-100 px-4 sm:px-5">
                {stops.map((stop, idx) => {
                  const isSelected = selectedPlaceKey === stop.id;
                  const whyOpen = expandedWhyId === stop.id;

                  return (
                    <div key={stop.id} className="py-4">
                      {/* Transit connector from previous stop */}
                      {idx > 0 && stop.travelFromPrev && (
                        <div className="mb-3 flex items-center gap-1.5 text-xs text-slate-500">
                          <Footprints
                            className="h-3.5 w-3.5 shrink-0 text-slate-400"
                            aria-hidden="true"
                          />
                          <span>{stop.travelFromPrev}</span>
                        </div>
                      )}

                      <div className="flex items-start gap-3">
                        {/* Numbered stop badge matching Leaflet map pin */}
                        <button
                          type="button"
                          onClick={() => onFocusPlace(d.day, stop.id)}
                          aria-label={`Locate stop ${idx + 1}: ${stop.name} on map`}
                          className="mt-0.5 flex h-7 w-7 shrink-0 touch-manipulation items-center justify-center rounded-full font-mono text-xs font-semibold text-white transition-transform hover:scale-105"
                          style={{ backgroundColor: dayColor }}
                        >
                          {idx + 1}
                        </button>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          {/* Metadata row (unboxed · separators) */}
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-mono tabular-nums text-slate-700">
                              {stop.timeLabel || stop.timeOfDay}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{stop.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-slate-700">
                              ${(Number(stop.estimatedCostUSD) || 0).toLocaleString()}
                            </span>
                            {stop.locked && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-sky-700">Locked</span>
                              </>
                            )}
                          </div>

                          {/* Place title (click to highlight on Leaflet map) */}
                          <button
                            type="button"
                            onClick={() => onFocusPlace(d.day, stop.id)}
                            className={`group inline-flex touch-manipulation items-center gap-1.5 text-left text-sm font-semibold transition-colors ${
                              isSelected
                                ? "text-sky-700"
                                : "text-slate-900 hover:text-sky-700"
                            }`}
                          >
                            <span>{stop.name}</span>
                            <MapPin
                              className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-sky-700"
                              aria-hidden="true"
                            />
                          </button>

                          <p className="text-sm leading-relaxed text-slate-600">
                            {stop.description}
                          </p>

                          {/* Action row: Why this?, Lock, Move Up/Down */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedWhyId(whyOpen ? null : stop.id)
                              }
                              className="inline-flex min-h-[34px] touch-manipulation items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
                            >
                              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{whyOpen ? "Hide rationale" : "Why this?"}</span>
                            </button>

                            {!stagedRefinement && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onToggleLock(d.day, stop.id)}
                                  aria-label={
                                    stop.locked
                                      ? `Unlock ${stop.name}`
                                      : `Lock ${stop.name} so AI preserves it`
                                  }
                                  title={
                                    stop.locked
                                      ? "Locked (click to unlock)"
                                      : "Lock stop before AI edits"
                                  }
                                  className={`inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-md border text-xs transition-colors ${
                                    stop.locked
                                      ? "border-sky-200 bg-sky-50 text-sky-700"
                                      : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                                  }`}
                                >
                                  {stop.locked ? (
                                    <Lock className="h-3.5 w-3.5" />
                                  ) : (
                                    <Unlock className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => onMoveStop(d.day, idx, -1)}
                                  aria-label={`Move ${stop.name} earlier`}
                                  className="inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-35"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === stops.length - 1}
                                  onClick={() => onMoveStop(d.day, idx, 1)}
                                  aria-label={`Move ${stop.name} later`}
                                  className="inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-35"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {whyOpen && stop.whyThis && (
                            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
                              {stop.whyThis}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>

      {/* Local Travel Tips */}
      {displayedPlan.tips && displayedPlan.tips.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h3 className="mb-3 text-base font-semibold text-slate-900">
            Local travel tips
          </h3>
          <ul className="space-y-2 text-sm leading-relaxed text-slate-700">
            {displayedPlan.tips.map((tip, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="pt-0.5 font-mono text-xs font-medium tabular-nums text-slate-400">
                  0{i + 1}
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
