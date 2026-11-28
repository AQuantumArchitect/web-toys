import { version } from '../package.json';
import { HOME_URL, REPO_URL } from './pages.js';

export default function SiteFooter({ children }) {
  return (
    <footer className="px-4 py-6 text-center text-sm text-stone-600">
      {children && <p className="mb-2">{children}</p>}
      <p>
        <a className="underline" href={HOME_URL}>lukespooner.com</a>
        {' · '}
        <a className="underline" href={REPO_URL}>Source</a>
        {' · '}
        <a className="underline" href={`${REPO_URL}/blob/main/LICENSE`}>MIT License</a>
        {' · '}
        <span>v{version}</span>
      </p>
    </footer>
  );
}
