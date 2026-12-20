import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { getDesktopBridge } from './lib/desktop';
import './styles.css';

// En escritorio el fondo del documento es transparente para que se vean las esquinas
// redondeadas de la ventana; en navegador se mantiene el fondo de la paleta.
if (getDesktopBridge()) {
  document.documentElement.classList.add('desktop-host');
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('No se encontró el elemento #root.');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
