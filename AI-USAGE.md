# AI Usage

## Tools Used
- **Lovable AI:** Initial UI scaffolding and layout prototyping.
- **Gemini:** Local Vite/React migration, UTF-8 encoding fixes, Royal Violet desktop layout porting, Trust Score logic verification (computeTrustProfile), Docker setup, and documentation.

## Where the AI Was Wrong & How I Caught It
- **Trust Score Penalty Mismatch & Clamping:** During the migration to the local Vite/React project, the AI-generated version of computeTrustProfile did not match the exact original penalty weights and bounds.
- **How I Caught It:** While checking the migrated dashboard against the original data, several outlets and VIP accounts showed unexpected scores and flags.
- **How I Fixed It:** I inspected computeTrustProfile in src/App.jsx, restored the exact penalty rules (-18 same-wall cluster, -15 quick <5 min check-in, -8 missing duration, -15 repeated INR 0 billing) with Math.max(15, Math.min(100, score)) clamping, rebuilt with npx vite build, and verified the updated scores locally.
