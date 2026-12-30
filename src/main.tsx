import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import { createRoot } from 'react-dom/client';
import { App } from './studio/App';
import './studio/styles.css';

createRoot(document.getElementById('root')!).render(<App />);
