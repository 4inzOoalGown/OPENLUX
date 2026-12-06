import { createRoot } from 'react-dom/client';
import App from './ui/App';
import { store } from './store';
import * as actions from './actions';
import * as library from './library';
import './styles.css';

// test and support hook (used by the automated checks)
(window as unknown as { __lp: unknown }).__lp = { store, actions, library, cad: () => import('./cad/import') };

createRoot(document.getElementById('root')!).render(<App />);

// project file passed on the command line (double-click on a .lpj file)
if (window.lp?.initialFile) {
  window.lp.initialFile().then((f) => { if (f) void actions.openPath(f); });
  window.lp.onOpenPath((f) => void actions.openPath(f));
}
