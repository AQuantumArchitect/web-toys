# Shape Then Style

In **Three passes**, roll three things to make one drawing. Any entity can land on any pass. The job changes as you move from the whole page down to the smallest marks.

1. **Overarching.** Borrow the first entity’s silhouette. A moth could give you a tent shape or a wide fan.
2. **Mid detail.** Borrow structure or skin from the second entity. A telephone could turn those wings into two cupped earpieces, or give each wing a rotary dial.
3. **Fine detail.** Look closely at the third entity. A geode could leave tiny facets along the wing edges or a few crystals at the antenna tips.

Each card names the entity and its job. Open **Feature hints** for two things to look for at that scale. Two artists can start with the same card and find entirely different features. Open `/shape-then-style/?seed=113436` to play the illustrated teapot, fern and moth card from the beginning.

## Playing a round

In party mode, draw the current pass before revealing the next one. The handoff button names the next artist. To use real names instead of numbers, open **Names** in the table bar and type one for each seat (up to 24 characters); a name applies when you leave its field. The pass heading, handoff button, recap, Copy prompts and Print then say that name, and a blank seat stays `Artist N`. Names are kept for this tab only, like party size and the round, and never go into the shared card link. The starting artist rotates each round. Solo cards do not advance the party rotation. Changing a drawing option (theme pack, exercise or wildness) starts a fresh card without changing the party round or rotation. When the last pass is revealed, a recap lists every pass with its artist, role and word above **New card**. In solo mode, revealed passes stay on the desk together. Re-roll the active pass as often as you like, step back one re-roll with **Previous roll** (it stops at the first take), or lock it while you draw. Advancing keeps your earlier choices and unlocks the new pass. Choose **Silhouette warmup** for a one-pass round. After **New card** or an option change, the browser Back button returns to the previous card and the round it was dealt in. To pace each pass, set **Pass timer** (Off, 1, 2, 3 or 5 min) in the table bar: the active pass then gets a countdown with **Start**/**Pause** and **Reset**. Re-rolls and locks leave the countdown running and a new pass or card clears it; like party size and mode, the timer setting survives a reload in the same tab but is not part of the shared link.

**Copy card link** saves the seed, pack, exercise, wildness and re-roll counts for the revealed passes. Opening the link restores those prompts and their next reveal. Party size, player names, rotation and mode survive a reload in the same tab but are not part of the shared link; the active lock is not saved at all. **Copy prompts** gives the revealed words and jobs as text. **Print** includes the same passes, their optional feature ideas and the full replay link. Its footer names the pack, exercise and seed; on a three-pass card it also names a wildness other than Balanced (the printed footer reads `Kitchen · Three passes · Similar tags · Seed 113436`). The **Drawing options** summary shows the same pack, exercise and wildness labels. In party mode, Copy prompts and Print both name each pass's artist (copied text reads `Artist 1: Overarching — Teapot. Borrow its silhouette.`), and the printed footer adds the round before the seed. Solo copies and prints leave out the artist and round.

## How rolls work

All entities come from the [shared catalog](../src/toys/layers/tables/entities.json). Each has a kingdom, descriptive tags and observations at three scales. A pack filters this catalog by tag. For example, Ocean selects the marine tag, which reaches across kingdoms to kelp, submarines and urchins. Kitchen selects the kitchen tag in the same way, reaching foods, vessels, utensils and small appliances such as waffles, teapots, whisks and toasters.

**Balanced** draws choose an unused kingdom uniformly, then a tag within it uniformly, then an entity carrying that tag uniformly. An entity can appear on several tag branches. The card count counts each ordered trio of words once, regardless of how many branches lead to it. Re-rolls can repeat.

Wildness affects the second and third passes. **Similar tags** and **Distant tags** each try three eligible draws. The roller scores each by the fraction of its tags shared with either earlier entity and keeps the highest or lowest respectively. Ties keep the first draw. Every setting keeps all three kingdoms different.

The seed, pass index and re-roll counter establish each pass’s random stream. Catalog order and earlier entities determine how the stream maps to a word. Earlier links and the `/layers/` redirect retain their seed, pack and revealed depth and draw from the new catalog. Old pair and twist rounds continue as three-pass cards.

## Checking the game

Run `npm run build` and `npm test`. With `npm run dev` running, open `/tests/shape-then-style.browser.html` for the rendered 390px check. It plays all three passes through the legacy route, checks card reading order and horizontal bounds, opens hints, locks each pass and checks that each handoff names the next artist. It verifies that the recap pairs each artist with the right word and fits at 390px. New card must clear the recap and start Round 2 with Artist 2. Browser Back must return to the Round 1 card and recap, and Forward to Round 2; re-rolls, Previous roll and reveals must not add history entries. The check then finishes the second card, switches to solo, checks the print sheet, changes wildness, tests copy feedback and reloads to verify that solo mode persists.
