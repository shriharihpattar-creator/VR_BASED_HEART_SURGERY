import './app/boot';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './index.css';
import App from './App';
import { useApp } from './app/store';

// A new version was deployed: its service worker takes over as soon as it has downloaded. If the page is
// just showing the landing page (no case, no sheet, not in VR), reload into the new version straight away;
// otherwise keep going and the new version opens next time.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const s = useApp.getState();
    if (!hadController || reloaded || s.screen !== 'start' || s.sheet || s.xr) return;
    reloaded = true; location.reload();
  });
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
