# Possible upgrades and use cases (assessed 2026-11-30)

Candidate upgrades with verdicts. Nothing here is built yet unless stated.

## 1. Extraction evaluation harness (voice note to work order): highest priority

**Why.** A misheard number on a wheel is a safety and liability issue. Example: "475 ft-lb" heard as "45". The app already flags torque outside 300–900 ft-lb (`domain/torque.ts`, TMC RP 237), so that example would show **low**. Plausible-but-wrong values, though, are not caught: 450 vs 475, the wrong wheel position, the wrong unit, or the wrong tire size (11R22.5 vs 11R24.5). A harness catches regressions before a technician ever sees them.

**Build**
- **Test set:** 50 or more cases. Start with **text transcripts**, which are cheap to write, then add **real yard audio** later (air-wrench noise, English/French code-switching, accents). Errors come from both transcription (Deepgram) and extraction (the LLM), so test both layers separately.
- **Case format:** transcript (and optional audio) → expected fields: unit, positions, torque values, tire size, DOT/serial, labour, parts, PO.
- **Scorers:**
  - **exact match** for every number and identifier (no LLM judge for safety fields)
  - **field-level precision and recall** for line items
  - **an LLM judge only for free-text notes**
- **Gate.** Run with `vitest` (already set up) and in CI. Any prompt or model change must keep 100% on safety fields.
- **Product guardrail.** In the review screen, show extracted torque values back to the tech for one-tap confirmation, even when they're in range.

## 2. RAG over manufacturer torque PDFs: use a structured spec table instead

Torque and inflation specs are small, exact, tabular data. Retrieval-augmented generation can retrieve the wrong row or paraphrase a number, which is the wrong tool for a safety value. Instead:
- **Build** a curated spec table (wheel type, stud/nut size, mounting system → torque range), each row citing its source document.
- **Validate** every spoken value against it with a deterministic lookup. This also replaces the generic 300–900 range with exact per-wheel ranges.
- **Licensing.** Check before copying manufacturer tables. Storing your own table with citations is safer than redistributing their PDFs.
- **Where RAG would help later:** a "how do I…" assistant over long service manuals. That's a nice-to-have, not safety-critical.

## 3. Y.js (CRDT) sync engine: not for v1

CRDTs shine when several people type in the same text at once. Work orders are structured records, so a simpler design is enough and easier to reason about:
- an **IndexedDB outbox**, where everything is saved on the device first
- **service-worker sync** when signal returns, with idempotent uploads
- **per-field rules:**
  - office-owned fields (prices, PO) win
  - technician notes and photos append
  - the latest timestamp wins elsewhere
  - real conflicts are shown to the owner

Y.js would also need a separate sync server beside Supabase. Revisit only if the app later has true simultaneous co-editing.

## 4. Mobile document scanner (edge detection, perspective correction): later, low

**Use case:** photographing paper POs, delivery slips and vendor invoices.
- The referenced approach is Python/OpenCV on a server. In a phone web app it would need OpenCV.js (several MB).
- Modern phone cameras already have document scanning, so start with a plain photo upload. Add OCR (Tesseract.js, free) only if pilots show demand, and expect weak results on crumpled paper.

## 5. TF-IDF / BM25 search: not needed

Search over parts, units and jobs at this scale works with plain filtering or the database's full-text search (Postgres in Supabase). Don't build a custom engine.

## Reference repos (suggested by Gemini, checked on GitHub 2026-11-30)

| Repo | Facts | Verdict |
|---|---|---|
| jgaehring/bg-sync-outbox | MIT, 4 stars, last update Jan 2020 | **Read, don't depend.** Clear demo of the outbox pattern. But the Background Sync API it relies on is Chromium-only: iPhone Safari and Firefox don't support it. Use **Workbox background-sync** (maintained by Google) plus our own retry on `online` and on app open, so iPhones still sync. |
| clintharris/IDBSideSync | **No licence** (all rights reserved), "experimental", inactive since Dec 2022, 25 stars | **Skip.** Can't legally reuse the code, and a CRDT/HLC operation log is overkill for structured work orders (see item 3). |
| kevincennis/AudioStore | MIT, 76 stars, last update Feb 2023 | **Borrow the idea, not the library.** It streams *decoded* audio from IndexedDB for playback. TreadFleet voice notes are compressed blobs (about 0.5-2 MB for a few minutes), which IndexedDB stores directly. The useful idea: save audio **chunks while recording** (MediaRecorder timeslice of about 5 s, each chunk appended to IndexedDB), so a phone call, crash or dead battery mid-walkaround loses at most a few seconds. About 30 lines; no dependency. Note: iPhone Safari records MP4/AAC, not WebM, and Deepgram accepts both. |
| matgCodes/fleet-maintenance-planning | **No licence**, 0 stars; a personal "sanitized" planning repo with AI-agent scratch files for one fleet's API | **Skip.** The "tire reconciliation pipeline" is a scratch folder of research notes, not a reusable pipeline. No licence means no reuse. |
| jmnda-dev/fleetms | MIT, 37 stars, active (Oct 2026); Elixir/Phoenix/Ash; README says "learning and portfolio project"; **no tire module** | **Reference for the data model only.** Different stack, and it serves the fleet owner's side (TreadFleet is the tire-service side). Worth comparing its work-order and inspection schemas (parts, labour, service groups, custom inspection forms) with `src/domain/types.ts` to spot missing fields for the later fleet portal. |

**Maintained building blocks to use instead**
- **Dexie.js** (Apache-2.0, widely used) for IndexedDB tables: outbox, jobs, audio chunks.
- **Workbox** for the service worker and background sync, with a manual-retry fallback for iOS.
