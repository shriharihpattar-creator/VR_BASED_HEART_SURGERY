import { PHONE } from './app/device';
import './app/boot';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './index.css';
import App from './App';
import { useApp } from './app/store';
import { installPressFeedback } from './ui/press';
import { installGlobalErrorNotes } from './ui/Recover';

installPressFeedback();
installGlobalErrorNotes();

performance.mark('cv:boot');

// Offline support: the service worker is registered only after the heart is on screen (or after 8 s), so its
// precache download does not compete with the first load. A new version takes over in the background and opens on the
// next visit: the page is no longer reloaded under the user (that made the heart disappear and come back late).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const register = () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
  let done = false;
  const go = () => { if (done) return; done = true; const ric = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback; if (ric) ric(register); else setTimeout(register, 500); };
  const stop = useApp.subscribe((s) => { if (s.heartLoad.state !== 'loading') { stop(); setTimeout(go, 1500); } });
  setTimeout(go, PHONE ? 45000 : 8000);   // (keeping everything for offline use is about 20 MB: not while a phone is opening the page)
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
// the pre-script shell in index.html: fade it out once the page has drawn (the landing shows the same picture there)
{
  const shell = document.getElementById('boot-shell');
  if (shell) requestAnimationFrame(() => setTimeout(() => { shell.style.opacity = '0'; setTimeout(() => shell.remove(), 500); }, 250));
}
