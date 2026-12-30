import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { pages, SITE_ORIGIN } from './src/pages.js';
import { renderSitemap } from './src/sitemap.js';
import { renderToyLinks, TOY_LINKS_MARKER } from './src/toyLinks.js';

// Fills the toy list in 404.html (the only page with the marker).
const toyLinks = () => ({
  name: 'toy-links',
  transformIndexHtml: (html) => html.replace(TOY_LINKS_MARKER, () => renderToyLinks(pages)),
});

const sitemap = () => ({
  name: 'sitemap',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: renderSitemap(pages) });
    this.emitFile({
      type: 'asset',
      fileName: 'robots.txt',
      source: `User-agent: *\nAllow: /\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`,
    });
  },
});

// Multi-page build: each toy is its own HTML entry, so no client router and
// no SPA fallback are needed. Output: dist/index.html, dist/<toy>/index.html,
// dist/404.html.
export default defineConfig({
  plugins: [react(), toyLinks(), sitemap()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        trebuchet: resolve(import.meta.dirname, 'trebuchet/index.html'),
        shapeThenStyle: resolve(import.meta.dirname, 'shape-then-style/index.html'),
        layers: resolve(import.meta.dirname, 'layers/index.html'),
        notFound: resolve(import.meta.dirname, '404.html'),
      },
    },
  },
});
