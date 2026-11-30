# AI Travel Planner

Enter a destination, budget, pace, and trip vibe to generate a geographically clustered day-by-day itinerary with transit estimates, `"Why this?"` stop rationales, conversational edits with staged previews, and an interactive OpenStreetMap workspace—with zero paid map API keys required.

## Features

- **Structured Day-by-Day Stops**: Generates real, OpenStreetMap-searchable stops with suggested arrival times, categories, estimated costs, and walking/transit metrics between consecutive stops.
- **"Why This?" Rationale & Pace Modes**: Choose `Relaxed`, `Balanced`, or `Packed` pace and expand `"Why this?"` on any stop to see how it fits your budget and preferences.
- **One-Message Refinement + Staged Preview**: Ask for changes in plain language (e.g., *"Make Day 2 slower"* or *"Lower dining costs"*). Preview the proposed edit before applying it, lock favorite stops so AI edits preserve them, reorder stops manually, or undo with one tap.
- **Today Companion Mode**: Switch between the full trip overview and a focused single-day companion view designed for use on the go.
- **Interactive Map (Zero API Keys)**: Powered by **Leaflet**, **OpenStreetMap** tiles, and **Nominatim** geocoding (1 req/sec throttled queue + session caching + destination bounding-box bias) plus submit-only address search.
- **Offline-Ready Local Saving**: Save, reopen, and manage trips directly in `localStorage` with zero sign-up required.

## Screenshots

> Add your screenshots to `docs/screenshots/` before pushing to GitHub (`1440x900` desktop split view and `390x844` mobile view).

| Desktop Split Workspace | Interactive Day Map & Search | Mobile Companion & Saved Trips |
| --- | --- | --- |
| ![Desktop Trip Planner](docs/screenshots/desktop-planner.png) | ![Interactive OpenStreetMap Route](docs/screenshots/map-routes.png) | ![Mobile Itinerary and Saved Trips](docs/screenshots/mobile-view.png) |

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Mapping & Geocoding**: Leaflet, `react-leaflet`, OpenStreetMap tiles, Nominatim API (no API key or billing required)
- **Backend**: Express + Node.js (`server.ts`)
- **AI**: `@google/genai` SDK (`gemini-4-hydrogen` with structured JSON schema output)

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Create a `.env` file (see `.env.example`):

   ```env
   GEMINI_API_KEY="your_gemini_api_key"
   ```

3. **Run the development server**

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000`.

4. **Build for production**

   ```bash
   npm run build
   npm start
   ```
