import { createRoot } from 'react-dom/client';
import App from './ui/App';
import { store } from './store';
import * as actions from './actions';
import './styles.css';

// test and support hook (used by the automated checks)
(window as unknown as { __lp: unknown }).__lp = { store, actions, cad: () => import('./cad/import') };

createRoot(document.getElementById('root')!).render(<App />);
