# Intersect Field Pulse

A Vite + React desktop dashboard (Royal Violet theme) built for BDMs to manage territories, plan efficient routes, and surface outlet visit trust/anomaly signals from the supplied CSV data.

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
- **Action Checklist:** Context-aware visit checklists (max 5 items per outlet).

## What I Assumed
- BDMs need fast, actionable guidance on who to visit and what to discuss first, rather than heavy admin forms.
- Short check-ins (<5 min), missing durations, and repeated zero-billing visits are practical indicators of low-quality or unverified visits.
- Outlets located within 100m of each other (e.g., same-wall clusters in Madurai) should be flagged so managers know GPS alone cannot distinguish them.

## What I Left Out
- **Live Backend / Database & Auth:** Kept the app client-side using pre-processed JSON from the supplied CSVs so it runs instantly in under 15 minutes with zero setup friction.
- **GPS Anti-Spoofing & Photo Proof:** Avoided adding mandatory selfie/check-in friction that would slow down BDMs on the road.
- **Offline Sync & Mobile App:** Focused on delivering one sharp, working desktop flow first.

## What I Would Do Next
- Connect a real backend (Postgres/Supabase) with role-based login for the 12 BDMs and managers.
- Add offline-first PWA caching so BDMs can tick off checklists in low-signal areas.
- Introduce feedback loops where BDMs can verify or dispute same-wall cluster flags with a quick note.

## Local Development
- npm install
- npm run dev

## Production Build
- npm run build

## Run with Docker
- docker build -t intersect-field-pulse .
- docker run -p 8080:80 intersect-field-pulse
