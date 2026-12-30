import '@fontsource-variable/anek-tamil';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './fonts.css';
import './styles.css';

// Keeps the page itself on the phone, so GeoGang opens without a signal. Only the published site has this worker's file list.
if (import.meta.env.PROD && import.meta.env.VITE_BACKEND_URL && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
