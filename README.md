# web-toys

Small, static web toys by Luke Spooner, live at **https://toys.lukespooner.com**. No backend, no accounts, no trackers, no external fonts.

![Toy index](public/og.png)

## The toys

### Kid Lobber: [toys.lukespooner.com/trebuchet](https://toys.lukespooner.com/trebuchet/)
A simplified hammock-trebuchet physics calculator. Set arm, counterweight, sling and fulcrum, and get a landing zone plus Peak G, max height and impact speed readouts with SAFE / CAUTION / DANGER bands and a side-view diagram. It is a rough-estimate toy: never launch a person, test only with sandbags. Spec: [docs/SPEC-trebuchet.md](docs/SPEC-trebuchet.md).

![Kid Lobber](public/screens/trebuchet.png)

### Shape Then Style

A teapot, a fern, a moth. One artist might keep the teapot’s outline, build its belly out of fronds, and tuck eyespots between the leaflets. Roll three entities and decide what to borrow at each scale. Share a card to compare drawings, or pass the paper after each reveal.

**[Play Shape Then Style](https://toys.lukespooner.com/shape-then-style/)** · [Rules and roll tables](docs/shape-then-style.md)

![A teapot gains fern branches and moth eyespots over three passes](public/screens/shape-then-style.svg)

## Run locally

Needs Node 22.

```sh
npm ci
npm run dev      # dev server
npm run build    # static site in dist/
npm test         # includes HTTP tests against dist/
npm run preview  # serve dist/
npm run previews # re-capture the Kid Lobber screenshot and share images (needs local Chrome)
```

Run `npm run previews` after changing the Kid Lobber page. It rebuilds the site and captures the default URL at a 1024 px wide viewport. The crop runs from the safety readouts down to the diagram key and is saved as `public/screens/trebuchet.png`. The same crop goes into the screenshot windows of `public/og-trebuchet.png` and `public/og.png`, and the rest of each share image is left untouched.

Stack: Vite + React + Tailwind, multi-page build (one HTML entry per toy).

For production hosting, run `npm run build` and then `npm start`. The server listens on `PORT` (default 3000), serves the pages and assets in `dist/`, and returns `dist/404.html` with HTTP 404 for unknown paths.

Successful file responses carry content-based ETags. HTML revalidates on reuse, hashed assets are cached for one year, and other public files can be reused for one hour before revalidation is required.

## License
[MIT](LICENSE).

Both toys started as one-off chat artifacts in 2025 that were never saved. `docs/reference/` keeps the last known source for reference only.
