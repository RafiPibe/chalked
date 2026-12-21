import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { unlockAudio } from './game/audio';
import App from './App';
import './index.css';

// Browsers require a gesture before audio can start.
window.addEventListener('pointerdown', unlockAudio, { once: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
