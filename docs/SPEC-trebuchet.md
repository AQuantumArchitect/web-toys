# Spec: Kid Lobber (hammock trebuchet calculator)

Source: Luke's Jul 30, 2025 design session (old Claude chat, 10 messages). Luke had built an ~18-inch trebuchet that throws marbles for his kids and was *speculating* about a much larger "kid lobber" that sets a child down in a lake or pool. The calculator is a physics toy for exploring that speculation. It is not a build guide.

## Framing (non-negotiable)
- A short, visible notice on the page: this is a simplified physics toy; numbers are rough estimates; never launch a person; test only with sandbag dummies; real rides need real engineering review. Keep it light, not preachy.
- G-force and landing-zone safety are first-class outputs, not footnotes.
- Name on the page: "Kid Lobber" (subtitle: hammock-trebuchet physics). Mention the 18-inch marble trebuchet as the origin story.

## Mechanism being modeled
Hammock-style "lobber", not a snap-launch trebuchet. The rider starts already lying in a full-body sailcloth sling (like a hammock) hanging from the long arm. The counterweight drops, the arm rotates, and the rider is lifted in a smooth arc. Two modes:
1. **Pendulum swing (default, safest):** no release; rider swings and is set down / dropped near the bottom.
2. **Ballistic release:** rider released at a chosen angle and flies a lazy, high, slow arc into water. Tuned for "slow and high", never "fast and long".
Ideas from the chat worth a footnote: dock-mounted so a short landing is still water; mildly elastic tethers; a phone in a bag of rice as an accelerometer (phyphox etc.); dummy runs first; parent-operated trigger.

## Inputs (from Luke's last revision; keep these defaults)
| Param | Default | Unit | Notes |
|---|---|---|---|
| armLength | 5.0 | m | total beam length |
| armRatio | 4.0 | – | long arm : short arm |
| counterWeight | 500 | kg | |
| projectileWeight (rider) | 50 | kg | |
| slingLength | 2.5 | m | hammock suspension length |
| startAngle | 30 | ° from horizontal | arm start position |
| fulcrumHeight | 8.0 | m | pivot height above ground/water |
| releaseAngle | 45 | ° from vertical | ballistic mode only |
| enableRelease | false | bool | pendulum vs ballistic |
Add: a **landing-zone multiplier** (default 1.0x height, Luke's original ask: "how far from the target we suspect they will land, with a safety of like 1x the height of launch"; his last code used 0.5x, so expose it as a slider 0.5–2.0).

## Model (port from `docs/reference/trebuchet-rev3-luke-2025-07-30.jsx`, then clean up)
- long/short arm split by ratio; counterweight drop height from geometry (start angle, short arm); usable energy with 70% efficiency (label it a heuristic, typical 30–50% for snap trebuchets, higher for slow rotational lifts).
- arm mass ≈ 15 kg per metre; moment of inertia I = I_arm + I_cw + I_payload; ω_max from energy; v = ω·r; centripetal g = v²/r/g (+1 g for gravity at the bottom of the swing — call out which is shown).
- Ballistic: release height, vx/vy at release, time of flight to ground/water level, range, apex height, impact speed √(vx² + vy_impact²).
- Pendulum: impact speed from swing height, v = √(2gh).
- Landing zone: expected distance ± (multiplier × max height); "clear from X m to Y m from the base".
- Design warnings cover the rider starting below ground, the swing path or counterweight hitting the ground, a pendulum rise exceeding the swing radius (danger of sling slack past horizontal), release angles beyond the maximum swing, a start angle where the counterweight does not drop (caution: nothing launches, so the landing, height and impact readouts show N/A), and NaN/N/A guards.

## Safety bands (Luke's last revision; show the number AND the band, highlighted, with how far over/under)
| Metric | Safe | Caution | Danger |
|---|---|---|---|
| Peak G | < 3 g | 3–5 g | ≥ 5 g |
| Max height above water | < 5 m | 5–10 m | ≥ 10 m |
| Impact speed | < 9 m/s | 9–13 m/s | ≥ 13 m/s |
Earlier in the session Luke said the 4 g pendulum threshold "was fine" and "a 10 meter fall is way too far", so keep the bands configurable in one constants file.

## UX bugs Luke filed (must not regress)
1. Every safety number is displayed and highlighted, not just a colour.
2. Roll-up summary at top: "lands at 8.5 m ± 2.1 m at 9.1 m/s, peak 2.8 g".
3. Calculations complete before render (no undefined on first paint); checkbox is a boolean.
4. Number fields never rewrite what is being typed: only in-range values commit while typing, clamping happens on blur/Enter, and each field shows its range in the current units. While a typed number is outside the range the field sets aria-invalid and shows a note, listed in its aria-describedby but not announced live, naming the limit and the value leaving the field will use (e.g. "Above the maximum: leaving the field uses 12 m"). Only a real edit commits: focusing and leaving a field (or pressing Enter) without changing the shown number, or typing the shown number back in, leaves the stored value and the URL alone, so imperial and 2-decimal rounding never drift the value. ArrowUp/ArrowDown in a number field move the stored value to the next point on the field's slider grid (its slider step in the current units, dropping any typed draft) and stop at the range ends, so a key press never leaves an out-of-range draft.

## Nice to have
- Side-view SVG of the frame, arm, sling and the arc with the landing zone shaded.
- Energy budget bar (PE → losses → rider KE).
- Units toggle (metric / imperial).
- Share link via URL query params.
- Print button: a one-page sheet for taking a sandbag-test setup to the water. It shows the safety notice, the mode and every shown field in the selected units, the summary, the three readouts with band and margin, any design warnings, the clear zone, the full share link and the sandbag test log, followed by the diagram and its key. The sandbag test log is a write-in table with the columns Run, Landing distance, Max height (both headed with the selected unit), Peak g (phone) and Notes. Its predicted row repeats the summary's landing distance and zone and the Max height above water and Peak G readouts, showing N/A wherever those read N/A. Three blank rows follow, to fill in by hand at the water. The log has no on-screen fields and saves nothing. Controls, Testing ideas, the skip link and the compact summary bar are left out of the print.
- Pin as baseline: snapshots the current params so each safety readout shows the pinned value and the signed change (`baselineText`), and the summary shows the pinned summary line, in the selected units. Clear baseline removes it, and Reset keeps it. The baseline lives in component state only: it is not in the URL, storage, the compact summary bar or the status announcement.
- Undo reset: Reset from a non-default setup shows an Undo reset button at the end of the settings row and says so in a short status message. Undo reset puts back the exact params from before the reset (so with the same units the URL query matches again bit for bit), keeps the current units and baseline, and moves focus to Reset. The offer goes away once params change any other way (slider, number field, mode) or the page reloads; changing units keeps it. Reset on an already-default setup offers no undo. Like the baseline it lives in component state only: it is not in the URL, storage, the print sheet or the compact summary bar.
- Sweep chart (`src/toys/trebuchet/sweep.js`, `SweepChart.jsx`), below the energy bar: a line chart of one readout (Peak G, Max height above water or Impact speed; default Peak G) across one shown setting's whole slider range (default Counterweight), built from `computeLobber` with no new physics. The caution and danger regions are shaded from `SAFETY_BANDS`, the line has gaps where the readout is N/A, and the current value is marked. Each sweep point also carries the danger-level design warning codes `computeLobber` raises there (e.g. `swing-ground-collision`, `release-beyond-swing`), because a band alone can read SAFE where the overall result is DANGER. `dangerRanges` turns those into x ranges. As `crossings` does for changes to or from N/A, each edge is placed at the first sample in the new state. The chart hatches each range in red over the full plot height, with a solid red strip along the plot bottom. A key row under the axis reads "Hatched: a danger design warning fires" and is shown only when there is a range. Its aria-label names the range and readout and gives the setting value at each band crossing in the selected units (e.g. "reaches CAUTION near 1217 kg"), or says it stays in one band. It then names each danger range (e.g. "; a danger design warning fires below near 6.6 m", "above near 63°", "from near … to near …" or "across the whole range"), so it never says "stays in one band" without naming a danger range that exists. The selections are component state only: not in the URL, share link or print sheet, and the chart is left out of the print.

## Checking Kid Lobber

Run `npm run build` and `npm test`. With `npm run dev` running, open `/tests/trebuchet.browser.html` for the rendered 390px check. It checks the initial summary and horizontal bounds, that the compact summary bar appears off-screen and clears the focused counterweight field, validates number fields in both unit systems, checks that focusing, pressing Enter in and leaving every imperial field without editing keeps the URL at `?u=imp`, checks that ArrowUp in the arm ratio field drops an out-of-range draft and steps 4 to 4.1 in the field and the URL, and exercises the mode toggle, units toggle and Reset with URL sync. The browser check also covers the bar re-measuring after a viewport resize, and pinning a baseline: raising the counterweight shows `+` deltas, imperial re-formats the pinned values, Reset keeps the baseline and Clear baseline removes it. It also keeps the sweep chart, its selects and its svg inside 390px with the longest choices in both unit systems. That includes the danger hatching and key for the Start angle and Fulcrum height sweeps. It checks that changing the selects leaves the URL alone. It also checks Undo reset: Reset at the defaults offers none; Reset from `counterWeight=800&u=imp` leaves `u=imp` with Undo reset shown (kept through a units change), Undo reset brings back `counterWeight=800&u=imp` and hides, and moving a slider after another Reset drops the offer. For the print sheet, open the browser print preview at the default setup and at `?enableRelease=1&u=imp`: there should be no sliders, buttons or repeated summary bar.
