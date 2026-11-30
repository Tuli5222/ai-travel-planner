import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function createAiClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const stopSchema = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    timeOfDay: {
      type: Type.STRING,
      description: "One of: Morning, Afternoon, Evening",
    },
    timeLabel: {
      type: Type.STRING,
      description: "Suggested arrival time, e.g. 09:00 AM",
    },
    name: {
      type: Type.STRING,
      description:
        "Official real-world place name searchable on OpenStreetMap / Nominatim",
    },
    category: {
      type: Type.STRING,
      description:
        "Short category label such as Landmark, Museum, Food Market, Cafe, Park, Neighborhood",
    },
    description: {
      type: Type.STRING,
      description: "Concise 1-2 sentence practical activity description",
    },
    whyThis: {
      type: Type.STRING,
      description:
        "1-sentence transparent explanation of why this spot fits the budget, pace, and preferences",
    },
    travelFromPrev: {
      type: Type.STRING,
      description:
        "Estimated transit from previous stop on this day, e.g. '10 min walk · 0.8 km' or '15 min metro'. Empty string for the first stop of the day.",
    },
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
    destination: {
      type: Type.STRING,
      description: "Normalized destination city and country name.",
    },
    pace: {
      type: Type.STRING,
      description: "One of: relaxed, balanced, packed",
    },
    days: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          day: { type: Type.INTEGER },
          title: { type: Type.STRING },
          summary: {
            type: Type.STRING,
            description: "One-sentence overview of the day's theme and flow.",
          },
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

async function generateWithFallback(
  ai: GoogleGenAI,
  buildRequest: (model: string) => Parameters<typeof ai.models.generateContent>[0]
) {
  const primary = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
  const fallback = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";
  const models = Array.from(new Set([primary, fallback].filter(Boolean)));

  let lastError: unknown = null;

  for (const model of models) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await ai.models.generateContent(buildRequest(model));
      } catch (err: unknown) {
        lastError = err;
        const message = err instanceof Error ? err.message : String(err);
        const status =
          typeof err === "object" && err !== null && "status" in err
            ? Number((err as { status?: unknown }).status)
            : 0;

        if (status === 400 || status === 403) {
          throw err;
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

  throw lastError;
}

function sendGeminiError(res: express.Response, lastError: unknown) {
  const errStatus =
    typeof lastError === "object" && lastError !== null && "status" in lastError
      ? Number((lastError as { status?: unknown }).status)
      : 502;
  const errMessage =
    lastError instanceof Error ? lastError.message : "Failed to generate itinerary.";

  if (errStatus === 403 || errStatus === 400) {
    res.status(errStatus).json({
      error:
        "The Gemini API key was rejected or invalid. Please verify it in Settings > Secrets (or your local .env).",
    });
    return;
  }

  if (errStatus === 429) {
    res.status(429).json({
      error: "Rate limit reached. Please wait a moment and try again.",
    });
    return;
  }

  if (
    errStatus === 503 ||
    errMessage.includes("503") ||
    errMessage.includes("UNAVAILABLE") ||
    errMessage.includes("high demand")
  ) {
    res.status(503).json({
      error:
        "The AI model is temporarily experiencing high demand. Please click Plan my trip again in a few seconds.",
    });
    return;
  }

  res.status(502).json({
    error: errMessage || "Could not process your itinerary request. Please try again.",
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.post("/api/plan", async (req, res) => {
    const { destination, budget, days, pace, preferences } = req.body ?? {};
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
      res.status(400).json({ error: "Please check your inputs." });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error:
          "GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.",
      });
      return;
    }

    const stopsPerDayHint =
      validPace === "relaxed"
        ? "2 to 3 unhurried stops"
        : validPace === "packed"
          ? "4 to 5 stops"
          : "3 to 4 well-paced stops";

    const ai = createAiClient();

    const prompt = `Plan a practical, geographically clustered ${dayCount}-day trip to ${trimmedDestination} with a total budget of ${budgetNum} USD and a "${validPace}" pace (${stopsPerDayHint} per day).
${trimmedPrefs ? `Traveler preferences & vibe: "${trimmedPrefs}"` : ""}
Rules:
1. Order each day's stops geographically so consecutive stops make realistic walking or short transit sense.
2. Every stop's "name" MUST be a real, specific place searchable on OpenStreetMap / Nominatim (official landmark, museum, market, cafe, restaurant, or park name — not vague instructions).
3. Include realistic "travelFromPrev" estimates between consecutive stops (e.g., "8 min walk · 0.6 km", "14 min metro"), and "" for the first stop of each day.
4. Provide a concise, honest "whyThis" explanation for each stop explaining how it fits the traveler's budget, pace, or vibe.
5. Make sure daily estimatedCostUSD equals the sum of its stops' estimatedCostUSD and stays realistic for the ${budgetNum} USD budget.
6. Set "locked": false on all initial stops.`;

    try {
      const response = await generateWithFallback(ai, (model) => ({
        model,
        contents: prompt,
        config: {
          ...(model.startsWith("gemini-4")
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: planSchema,
        },
      }));
      const text = (response.text ?? "").trim();
      if (!text) throw new Error("Empty response received from Gemini.");
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.days) || parsed.days.length === 0) {
        throw new Error("Unexpected itinerary format.");
      }

      res.json(parsed);
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  app.post("/api/refine", async (req, res) => {
    const { plan, budget, instruction } = req.body ?? {};
    const trimmedInstruction =
      typeof instruction === "string" ? instruction.trim().slice(0, 400) : "";

    if (!plan || !Array.isArray(plan.days) || !trimmedInstruction) {
      res.status(400).json({ error: "Please enter a refinement request." });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error:
          "GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.",
      });
      return;
    }

    const ai = createAiClient();

    const prompt = `You are refining an existing travel itinerary for ${plan.destination} (budget: $${budget} USD).
User change request: "${trimmedInstruction}"

Current itinerary JSON:
${JSON.stringify(plan)}

CRITICAL RULES:
1. Any stop where "locked": true MUST remain in the itinerary with its exact name, day, and locked: true preserved (unless only updating travelFromPrev if neighboring stops changed).
2. Apply the user's requested change naturally while keeping real OpenStreetMap-searchable place names, realistic travelFromPrev metrics, and updated whyThis explanations.
3. Provide a clear, 1-sentence "changeSummary" summarizing exactly what was updated.`;

    try {
      const response = await generateWithFallback(ai, (model) => ({
        model,
        contents: prompt,
        config: {
          ...(model.startsWith("gemini-4")
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              changeSummary: {
                type: Type.STRING,
                description:
                  "1-sentence summary of the specific edits made to the itinerary.",
              },
              plan: planSchema,
            },
            required: ["changeSummary", "plan"],
          },
        },
      }));
      const text = (response.text ?? "").trim();
      if (!text) throw new Error("Empty response received from Gemini.");
      const result = JSON.parse(text);
      if (!result.plan || !Array.isArray(result.plan.days)) {
        throw new Error("Unexpected refinement format.");
      }

      res.json(result);
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AI Travel Planner server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
