import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
// O estilo do mapa vem do próprio pacote, sem depender de um site externo.
import 'leaflet/dist/leaflet.css';
import './index.css';
import { registrarServiceWorker } from './utils/push';

// Service worker só para receber notificações push (não guarda páginas).
if (typeof window !== 'undefined') window.addEventListener('load', () => { void registrarServiceWorker(); });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
