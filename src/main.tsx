import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyDevicePerformanceAttributes } from './lib/devicePerformance';

applyDevicePerformanceAttributes();

// Register Service Worker immediately for persistent browser caching of all logos & images
if (typeof window !== 'undefined') {
  // Request persistent browser/device storage so mobile browsers preserve cached images & data
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persisted?.().then((alreadyPersisted) => {
        if (!alreadyPersisted) {
          navigator.storage.persist().catch(() => {});
        }
      }).catch(() => {});
    }
  } catch {}

  if ('serviceWorker' in navigator) {
    const registerServiceWorker = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          registration.onupdatefound = () => {
            const installingWorker = registration.installing;
            if (installingWorker) {
              installingWorker.onstatechange = () => {
                if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  installingWorker.postMessage({ type: 'SKIP_WAITING' });
                }
              };
            }
          };
        })
        .catch((error) => {
          console.warn('[SW] Service worker registration notice:', error);
        });
    };

    if (document.readyState === 'complete') {
      registerServiceWorker();
    } else {
      window.addEventListener('load', registerServiceWorker, { once: true });
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
