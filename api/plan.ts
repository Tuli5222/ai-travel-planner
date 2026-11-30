import type { IncomingMessage, ServerResponse } from "node:http";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";

type VercelRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
};

type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendJson(res: VercelResponse, code: number, data: unknown) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(code).json(data);
    return;
  }
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(data));
}

async function readBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const stopSchema = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    timeOfDay: { type: Type.STRING },
    timeLabel: { type: Type.STRING },
    name: { type: Type.STRING },
    category: { type: Type.STRING },
    description: { type: Type.STRING },
    whyThis: { type: Type.STRING },
    travelFromPrev: { type: Type.STRING },
    estimatedCostUSD: { type: Type.NUMBER },
    locked: { type: Type.BOOLEAN },
  },
  required: [
    "id",
    "timeOfDay",
    "timeLabel",
    "name",
    "category",
    "description",
    "whyThis",
    "travelFromPrev",
    "estimatedCostUSD",
  ],
};

const planSchema = {
  type: Type.OBJECT,
  properties: {
    destination: { type: Type.STRING },
    pace: { type: Type.STRING },
    days: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          day: { type: Type.INTEGER },
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          estimatedCostUSD: { type: Type.NUMBER },
          stops: {
            type: Type.ARRAY,
            items: stopSchema,
          },
        },
        required: ["day", "title", "summary", "estimatedCostUSD", "stops"],
      },
    },
    tips: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["destination", "pace", "days", "tips"],
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  const body = await readBody(req);
  const { destination, budget, days, pace, preferences } = body;
  const trimmedDestination =
    typeof destination === "string" ? destination.trim() : "";
  const budgetNum = Number(budget);
  const dayCount = Number(days);
  const validPace =
    pace === "relaxed" || pace === "packed" ? pace : "balanced";
  const trimmedPrefs =
    typeof preferences === "string" ? preferences.trim().slice(0, 300) : "";

  if (
    !trimmedDestination ||
    trimmedDestination.length > 100 ||
    !Number.isFinite(budgetNum) ||
    budgetNum <= 0 ||
    !Number.isInteger(dayCount) ||
    dayCount < 1 ||
    dayCount > 14
  ) {
    sendJson(res, 400, { error: "Please check your inputs." });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    sendJson(res, 500, {
      error:
        "GEMINI_API_KEY is not configured. Add it in Vercel Project Settings > Environment Variables.",
    });
    return;
  }

  const stopsPerDayHint =
    validPace === "relaxed"
      ? "2 to 3 unhurried stops"
      : validPace === "packed"
        ? "4 to 5 stops"
        : "3 to 4 well-paced stops";

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  const prompt = `Plan a practical, geographically clustered ${dayCount}-day trip to ${trimmedDestination} with a total budget of ${budgetNum} USD and a "${validPace}" pace (${stopsPerDayHint} per day).
${trimmedPrefs ? `Traveler preferences & vibe: "${trimmedPrefs}"` : ""}
Rules:
1. Order each day's stops geographically so consecutive stops make realistic walking or short transit sense.
2. Every stop's "name" MUST be a real, specific place searchable on OpenStreetMap / Nominatim (official landmark, museum, market, cafe, restaurant, or park name — not vague instructions).
3. Include realistic "travelFromPrev" estimates between consecutive stops (e.g., "8 min walk · 0.6 km", "14 min metro"), and "" for the first stop of each day.
4. Provide a concise, honest "whyThis" explanation for each stop explaining how it fits the traveler's budget, pace, or vibe.
5. Make sure daily estimatedCostUSD equals the sum of its stops' estimatedCostUSD and stays realistic for the ${budgetNum} USD budget.
6. Set "locked": false on all initial stops.`;

  const primary = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
  const fallback = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";
  const models = Array.from(new Set([primary, fallback].filter(Boolean)));

  let lastError: unknown = null;

  for (const model of models) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            ...(model.startsWith("gemini-4")
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: "application/json",
            responseSchema: planSchema,
          },
        });
        const text = (response.text ?? "").trim();
        if (!text) throw new Error("Empty response received from Gemini.");
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed.days) || parsed.days.length === 0) {
          throw new Error("Unexpected itinerary format.");
        }
        sendJson(res, 200, parsed);
        return;
      } catch (err: unknown) {
        lastError = err;
        const message = err instanceof Error ? err.message : String(err);
        const status =
          typeof err === "object" && err !== null && "status" in err
            ? Number((err as { status?: unknown }).status)
            : 0;

        if (status === 400 || status === 403) {
          sendJson(res, status, {
            error:
              "The Gemini API key was rejected or invalid. Please check your Environment Variables.",
          });
          return;
        }

        const isTransient =
          status === 503 ||
          status === 429 ||
          message.includes("503") ||
          message.includes("UNAVAILABLE") ||
          message.includes("high demand");

        if (isTransient && attempt < 2) {
          await sleep(1200 * (attempt + 1));
          continue;
        }
        break;
      }
    }
  }

  const errStatus =
    typeof lastError === "object" && lastError !== null && "status" in lastError
      ? Number((lastError as { status?: unknown }).status)
      : 502;
  const errMessage =
    lastError instanceof Error ? lastError.message : "Failed to generate itinerary.";

  if (errStatus === 429) {
    sendJson(res, 429, { error: "Rate limit reached. Please try again shortly." });
    return;
  }

  if (
    errStatus === 503 ||
    errMessage.includes("503") ||
    errMessage.includes("UNAVAILABLE")
  ) {
    sendJson(res, 503, {
      error: "The AI model is temporarily busy. Please try again in a few seconds.",
    });
    return;
  }

  sendJson(res, 502, { error: errMessage });
}
