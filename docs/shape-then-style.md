# Shape Then Style

Draw **Shape** big enough to fill the page. Leave the inside blank. Reveal **Style** and redraw or ornament that same form using the marks in the hint. For example, a gourd given clockwork detailing can keep its pear-shaped outline while its curves become interlocking teeth.

Party mode shows the current pass in large type. Pass the paper when revealing Style. Solo mode keeps earlier passes visible. A lock holds the current roll until the next pass. Two artists can also open the same card link and compare their drawings. The Players setting names the artist on each pass and on the advance button, and the starting artist rotates every round so everyone draws a Shape.

Under **Drawing options**, the shape warmup ends after one silhouette. **Add a twist** reveals an emotion or action after Style. Change the gesture, weight or rhythm of the existing marks.

## The draw

1. Choose one of six Shape kingdoms with equal probability.
2. Choose a category uniformly within that kingdom, then choose one Shape entry uniformly within the category. A slash-pair counts as one entry and lets the artist choose either silhouette.
3. Draw Style the same way, with the Shape kingdom removed from the eligible kingdoms. Each of the other five has a one-in-five chance.
4. In a twist round, flip between Emotion and Action and draw a word from that group.

Re-rolls use replacement. The pair count adds up, for each Shape kingdom, its number of Shape entries multiplied by the number of Style entries in all other kingdoms. The base collection has 263 shapes and 108 styles, yielding 23,670 possible pairs. Individual pair probabilities depend on the sizes of their branches.

## Tables and replay

The original lists live in [the JSON tables](../src/toys/layers/tables). Shape entries are singular nouns or slash-pairs. Style and twist entries each have a word and a short drawing instruction. Space, Ocean and Blocky world add branches inside existing kingdoms. Keep category names distinct within a kingdom and pass when adding a pack.

The URL records the seed, selected pack and exercise, plus one re-roll counter per revealed pass. The seed, pass index and counter determine that pass’s random stream. Opening a shared link restores the revealed prompts. Table order matters for replay. Old links through `/layers/` retain their seed and pack and start a card using the redesigned tables.

Print includes every revealed pass, the drawing hints and replay parameters. Copy prompts gives the same instructions as plain text.

## Checking the mobile layout

With `npm run dev` running, open `/tests/shape-then-style.browser.html`. The fixture plays a seeded card in a 390px iframe and checks the rendered bounds, lock state, pass order, solo view and print prompts.
