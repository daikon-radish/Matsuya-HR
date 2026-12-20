import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { getLang } from './lib/i18n';
import './styles.css';

// Japanese and Chinese share characters that are drawn differently; this picks the right ones.
document.documentElement.lang = getLang();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
