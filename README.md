# Intersect Field Pulse

A Vite + React desktop dashboard (Royal Violet theme) for BDM territory management, smart route planning, and outlet visit trust/anomaly scoring.

## Key Features
- **BDM & Manager Views:** Territory-level outlet tracking, segment filtering, and quick search.
- **Visit Trust & Anomaly Engine (computeTrustProfile):**
  - Starts at 100, clamped between 15 and 100.
  - Same-wall cluster penalty: -18 (when nearbyCount > 0 within 100m).
  - Quick/ghost check-ins (<5 min): -15 per visit.
  - Missing duration logs: -8 per log.
  - Repeated visits with INR 0 billing (visitCount >= 2 and lastVal === 0 && prevVal === 0): -15.
  - Levels: High (>=80), Medium (>=55), Low (<55).
- **Smart Route Optimizer:** Greedy nearest-neighbor route builder for the top 12 priority stops.
- **Action Checklist:** Context-aware visit checklists per outlet.

## Local Development
- npm install
- npm run dev

## Production Build
- npm run build

## Run with Docker
- docker build -t intersect-field-pulse .
- docker run -p 8080:80 intersect-field-pulse
