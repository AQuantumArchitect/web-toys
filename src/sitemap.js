import { SITE_ORIGIN } from './pages.js';

export function renderSitemap(pages) {
  const paths = ['/', ...pages.map(({ path }) => path)];
  const urls = paths.map((path) => {
    const loc = (SITE_ORIGIN + path).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return `  <url><loc>${loc}</loc></url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}
