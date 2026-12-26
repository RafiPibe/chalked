import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { unlockAudio } from './game/audio';
import App from './App';
import './index.css';
import { adoptSave, parkRun, SAVE_KEY } from './store/gameStore';
import { enterRoom } from './store/pvpStore';
import { fitViewport } from './viewport';

fitViewport();
window.addEventListener('resize', fitViewport);
window.addEventListener('storage', (e) => e.key === SAVE_KEY && adoptSave());

// Browsers usually require a gesture before audio can start; trying right away loads the samples and works where allowed.
unlockAudio();
// phones only accept a finished tap, and stop the sound again when the page goes to the background
for (const type of ['pointerdown', 'pointerup']) window.addEventListener(type, unlockAudio);

if (enterRoom()) parkRun();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
