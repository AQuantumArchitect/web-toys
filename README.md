# web-toys

Small, static web toys by Luke Spooner, live at **https://toys.lukespooner.com**. No backend, no accounts, no trackers, no external fonts.

![Toy index](public/og.png)

## The toys

### Kid Lobber: [toys.lukespooner.com/trebuchet](https://toys.lukespooner.com/trebuchet/)
A simplified hammock-trebuchet physics calculator. Set arm, counterweight, sling and fulcrum, and get a landing zone plus Peak G, max height and impact speed readouts with SAFE / CAUTION / DANGER bands and a side-view diagram. It is a rough-estimate toy: never launch a person, test only with sandbags. Spec: [docs/SPEC-trebuchet.md](docs/SPEC-trebuchet.md).

![Kid Lobber](public/screens/trebuchet.png)

### Shape Then Style

Draw a teapot in one line. Now keep that outline and run leaf veins through it. Each card pairs a silhouette with a different kingdom’s way of making marks. Play side by side with the same link, or pass the paper after the first drawing.

**[Play Shape Then Style](https://toys.lukespooner.com/shape-then-style/)** · [Rules and roll tables](docs/shape-then-style.md)

![A teapot outline, then the same teapot with branching leaf veins](public/screens/shape-then-style.svg)

## Run locally

Needs Node 22.

```sh
npm ci
npm run dev      # dev server
npm run build    # static site in dist/
npm test         # includes HTTP tests against dist/
npm run preview  # serve dist/
```

Stack: Vite + React + Tailwind, multi-page build (one HTML entry per toy).

For production hosting, run `npm run build` and then `npm start`. The server listens on `PORT` (default 3000), serves the pages and assets in `dist/`, and returns `dist/404.html` with HTTP 404 for unknown paths.

## License
[MIT](LICENSE).

Both toys started as one-off chat artifacts in 2025 that were never saved. `docs/reference/` keeps the last known source for reference only.
