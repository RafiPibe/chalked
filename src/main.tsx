import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { unlockAudio } from './game/audio';
import App from './App';
import './index.css';

// Browsers usually require a gesture before audio can start; trying right away loads the samples and works where allowed.
unlockAudio();
window.addEventListener('pointerdown', unlockAudio, { once: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
