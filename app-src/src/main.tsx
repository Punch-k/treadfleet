import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles.css';
import App from './App';
import { actions } from './store';
import { HOSTED } from './services';

// Demo-only URL options for walkthroughs and screenshots: ?seed=sample&role=owner|tech|fleet&lang=en|fr
const q = new URLSearchParams(location.search);
if (!HOSTED && q.get('seed')) actions.loadDemo();
if (!HOSTED && q.get('role')) { const r = q.get('role'); actions.setRole(r === 'tech' ? 'tech' : r === 'fleet' ? 'fleet' : 'owner'); }
if (q.get('lang')) actions.setLang(q.get('lang') === 'fr' ? 'fr' : 'en');
if (q.toString()) history.replaceState(null, '', location.pathname + location.hash);

// Offline: cache the app shell so the tech app opens with no signal (production build only).
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => undefined); });

if (HOSTED) void import('./backend/errors').then(m => m.installErrorReporting());

const root = createRoot(document.getElementById('root')!);
if (HOSTED) import('./ui/Auth').then(({ AuthGate }) => root.render(<StrictMode><AuthGate><App /></AuthGate></StrictMode>));
else root.render(<StrictMode><App /></StrictMode>);
