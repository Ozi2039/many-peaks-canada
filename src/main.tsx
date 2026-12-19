import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist/index.css';
import '@fontsource-variable/geist-mono/index.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import App from './App';
import { applyTheme, readTheme } from './lib/theme';
import { I18nProvider } from './lib/i18n';

applyTheme(readTheme());
createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <App />
  </I18nProvider>,
);
