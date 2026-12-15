import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { syncService } from './services/syncService';

// Google Maps Platform Two-Tier Quota & Auth Error Interception
if (typeof window !== 'undefined') {
  (window as any).gm_authFailure = () => {
    console.warn('[GoogleMaps] gm_authFailure triggered by Maps loader.');
    window.dispatchEvent(new CustomEvent('gmp-auth-failure'));
  };

  const origConsoleError = console.error;
  console.error = (...args: any[]) => {
    origConsoleError.apply(console, args);
    const joined = args.map((a) => (typeof a === 'string' ? a : a?.message || '')).join(' ');
    if (
      joined.includes('OverQuotaMapError') ||
      joined.includes('BillingNotEnabledMapError') ||
      joined.includes('QuotaExceeded')
    ) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  };
}

// Initialize offline-sync background service asynchronously after initial mount
if (typeof window !== 'undefined') {
  if ('requestIdleCallback' in window) {
    (window as any).requestIdleCallback(() => syncService.initialize());
  } else {
    setTimeout(() => syncService.initialize(), 500);
  }
}

// Register PWA Service Worker after window load to prevent precaching from contending with critical render
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    import('virtual:pwa-register').then(({ registerSW }) => {
      registerSW({
        immediate: false,
        onNeedRefresh() {
          console.log('[PWA] New version available');
        },
        onOfflineReady() {
          console.log('[PWA] App is ready to work offline');
        },
      });
    }).catch((err) => {
      console.warn('[PWA] Could not load service worker registration module:', err);
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
