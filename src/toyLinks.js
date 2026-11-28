// Static markup for the 404 page's toy list. vite.config.js injects it at build
// time, so 404.html needs no JavaScript and the list can't drift from pages.js.
// It lives under src/ so Tailwind picks up the class names.
const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const TOY_LINKS_MARKER = '<!-- toy-links -->';

export function renderToyLinks(pages) {
  return pages
    .map(
      (p) => `<li>
  <a href="${escapeHtml(p.path)}" class="block h-full rounded-xl border border-stone-200 bg-white p-5 shadow-sm hover:border-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-500">
    <h2 class="text-xl font-semibold">${escapeHtml(p.name)}</h2>
    <p class="mt-1 text-sm text-stone-600">${escapeHtml(p.pitch)}</p>
  </a>
</li>`,
    )
    .join('\n');
}
