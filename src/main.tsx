import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);
