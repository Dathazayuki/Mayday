import '@fontsource-variable/source-sans-3';
import '@fontsource/sora/700.css';
import './theme/global.css';
import './layout/layout.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { injectCssVariables } from './theme/css-variables';

injectCssVariables();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
