# Unit Comparison Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "เปรียบเทียบ" tab to `index.html` that compares 1–4 units side by side.

**Architecture:** New `<section class="hx-card" data-tabs="compare">` cards inside `#grid`, drawn by a new `drawCmp(S)` function in the main IIFE script (`index.html`, the `<script>` that starts with `const ALL = 'ทั้งหมด'`). It reads the existing calcs `kpi_u`, `facet_u`, `line_u`, `doc_spec` and `units` via `rowsOf()`, and the global filter state `P()` (asof, src, ptype). Called from `showTab`, `dash.onData`, and wherever `draw(); drawDoc(P())` is called.

**Tech Stack:** Plain JS + d3 already embedded; Playwright (pre-installed) for checks, served by `python3 -m http.server`.

**Spec:** `docs/superpowers/specs/2026-12-21-unit-compare-design.md`

## Global Constraints

- No new data files; no changes to existing cards' behaviour.
- Thai UI copy; reuse theme vars (`--card --ink --ink2 --mut --line --soft --acc --acc2`) so light/dark both work.
- Vacancy always from `src === 'j18'` rows of `kpi_u`.
- Delta chips via existing `chip(d, goodUp)`: goodUp = true for hc, doctors; false for vacant, leave, cross, retire5.
- Max 4 units. Hash format: `#tab-compare&u=<ucode>,<ucode>`.
- No horizontal page scroll at 390px width (tables scroll inside `.hx-tw`).

## Review Focus

- Unit with no row in the selected round/src (e.g. ucode 6370 has no j18 row) → its column shows "ไม่มีข้อมูลรอบนี้"/"—", no crash.
- Oldest round selected → no prev round → chip shows the existing "ไม่มีรอบก่อนให้เทียบ" text, no crash.
- Doctors data missing for the round → card shows a message instead of an empty table.
- ptype filter set (e.g. ข้าราชการ) → all numbers use that ptype; level row only meaningful for ข้าราชการ (show "—" when 0 denominators).
- Existing hash `#tab-lines` etc. still opens the right tab after hash parsing changes.

Checks for each live in `tests/compare.check.js` (Task 2).

---

### Task 1: Tab, picker, selection state

**Files:**
- Modify: `index.html` (nav button, 4 cards, CSS block, script)
- Create: `tests/compare.check.js`

**Interfaces:**
- Produces: `let cmpSel = []` (array of ucode strings); `cmpAdd(ucode)`, `cmpSimilar(ucode, k) -> string[]` (same province+unit_type in `units` for `S.asof`/`S.src`, nearest `hc`, excluding selected); `drawCmp(S)`; card ids `card-cmp`, `card-cmpptype`, `card-cmplines`, `card-cmpdocs`; elements `#cmp-q` (search input), `#cmp-dd` (dropdown), `#cmp-chips`, `#cmp-similar`, `#cmp-kpi` (table), `#cmp-pt`, `#cmp-lines`, `#cmp-lq`, `#cmp-more`, `#cmp-docs`.

- [ ] **Step 1:** Write `tests/compare.check.js` (node + playwright, `BASE` env default `http://localhost:8000/`) asserting: `#tab-compare` exists and clicking it shows `#card-cmp`; `index.html#tab-compare&u=10282` loads with 1 chip; clicking `#cmp-similar` gives 3 chips with ucodes `10282,12222,6280` in `location.hash`; typing `นครพิงค์` + Enter adds a 4th chip and `#cmp-q` becomes disabled; `index.html#tab-lines` still opens the lines tab; no `pageerror`.
- [ ] **Step 2:** Run `python3 -m http.server 8000 &` then `node tests/compare.check.js` → FAIL (no `#tab-compare`).
- [ ] **Step 3:** Implement: nav button `data-tab="compare"` label "เปรียบเทียบ"; cards; picker (search over `units` names for current asof, max 30 hits, arrow/Enter/Escape keys); chips with colour dot `C(i)` and ×; initial-tab parse uses `location.hash.slice(1).split('&')`; when on compare tab write hash with `history.replaceState`; seed `cmpSel` from global `unit` filter when empty.
- [ ] **Step 4:** Re-run check → PASS for Task 1 assertions.
- [ ] **Step 5:** Commit `Add compare tab with unit picker`.

### Task 2: Comparison content

**Files:** Modify `index.html`; extend `tests/compare.check.js`.

**Interfaces:** Consumes Task 1 elements/state.

- [ ] **Step 1:** Extend the check with `#tab-compare&u=10282,12222,6280`, asof latest, src act, ptype all: `#cmp-kpi` first data row column 1 text contains `178`; vacancy row col 1 contains `32` and `15%`; doctors row col 1 contains `13`; KPI has 9 body rows; cells with class `hi`/`lo` exist; `#cmp-lines tbody tr` = 15 then after `#cmp-more` click > 15; `#cmp-docs tbody tr` ≥ 1. Review Focus checks: `u=6370` with src j18 shows "ไม่มีข้อมูลรอบนี้"; selecting the oldest round shows "ไม่มีรอบก่อนให้เทียบ"; selecting ptype ข้าราชการ changes the hc cell; 390px viewport has `scrollWidth <= innerWidth`; dark theme click no errors.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement in `drawCmp(S)`: 9 KPI rows as in prototype (`/tmp` prototype logic) — hc, vacant(j18)+%positions, leave+%, cross+%, retire5+%, doctors (doc_spec `scope 'u|'+ucode`, level `total`, sum of groups), %ข้าราชการ (kpi_u per ptype hc / all), %หญิง (facet_u dim gender), %ชำนาญการพิเศษขึ้นไป (facet_u dim level); hi/lo by % when present; ptype 100% bars; lines table from `line_u` (search `#cmp-lq`, top 15, toggle all, j18 shows "ว่าง n"); docs table from `doc_spec` level `group` excluding `ไม่มีวุฒิบัตรสาขา`, message when the round has no rows.
- [ ] **Step 4:** Run → PASS; screenshot light/dark/mobile and look at them.
- [ ] **Step 5:** Commit `Add comparison KPIs, staff mix, lines and doctors cards`.
