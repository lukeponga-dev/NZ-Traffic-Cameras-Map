# NZ Traffic Cameras Map

Interactive, mobile-first web application for exploring live New Zealand Transport Agency (NZTA) traffic cameras, fixed speed/safety cameras, active roadworks, and highway incidents across Aotearoa New Zealand.

## Features

- **Home Page**: Overview of live traffic camera, speed camera, and active road event counts, quick search, regional jump cards (Auckland, Wellington, Christchurch, Hamilton, Tauranga, Dunedin), featured live camera snapshots, and priority road alerts.
- **Interactive Map**: Full-viewport Leaflet map with OpenStreetMap tiles, viewport culling and grid clustering for smooth performance, and layer toggles for **Traffic Cameras**, **Speed Cameras**, and **Incidents**.
- **Live Camera Gallery**: Searchable and filterable gallery of NZTA camera snapshots with direct jump-to-map navigation.
- **Turn-by-Turn Navigation & Alerts**: Route calculation via Leaflet Routing Machine with GPS tracking (falling back to map view / Auckland CBD when geolocation is unavailable) and optional proximity alerts for nearby incidents.
- **Place & Traffic Search**: Location search powered by `@google/genai` with Google Maps grounding.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Leaflet / React Leaflet, Leaflet Routing Machine, Lucide React, Motion
- **Backend / Dev Server**: Express + Vite middleware (`server.ts`) on port `3000`
- **Data Parsing & Caching**: `fast-xml-parser` on the server with in-memory TTL/stale-while-revalidate caching (`GET /api/nzta/data`) and `localStorage` client caching

## Project Structure

```text
├── server.ts                       # Express server, Vite middleware, and cached /api/nzta/data proxy
├── index.html                      # HTML entry point and metadata
├── src/
│   ├── App.tsx                     # Root view switching (Home Page & lazy-loaded Map)
│   ├── components/
│   │   ├── HomePage.tsx            # Home dashboard, region jumps, featured cameras & incidents
│   │   └── Map.tsx                 # Interactive Leaflet map, layer controls, gallery & routing
│   ├── data/
│   │   └── speed_cameras.json      # Fixed speed and red-light camera locations
│   ├── lib/
│   │   └── gemini.ts               # Gemini Maps grounding search helper
│   └── services/
│       └── nzta.ts                 # Client data loader, speed camera merge & localStorage cache
```

## Getting Started

### Prerequisites

- Node.js 20+
- npm

### Installation & Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables (optional, required for Gemini place search):
   Copy `.env.example` to `.env` and set your key:
   ```env
   GEMINI_API_KEY="your_gemini_api_key"
   ```

3. Start the development server on `http://localhost:3000`:
   ```bash
   npm run dev
   ```

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Express + Vite development server on port 3000 |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run preview` | Previews the built Vite bundle |
| `npm run clean` | Removes the `dist/` build directory |

## Data Sources

- **Traffic Cameras & Road Events**: Fetched server-side via `GET /api/nzta/data` from the NZTA Traffic REST v4 API (`https://trafficnz.info/service/traffic/rest/4/cameras/all` and `/events/all/1`) with automatic background pre-warming and 60-second caching.
- **Speed & Red-Light Cameras**: Loaded from `src/data/speed_cameras.json` and merged with live camera data.
