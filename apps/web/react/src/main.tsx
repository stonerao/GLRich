import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installOverlayScrollbars } from '@w3d/ui/scrollbars';
import '@w3d/ui/styles.css';
import './styles/app.css';
import { standaloneExportPayload } from './runtime/export-payload';

installOverlayScrollbars();
const root = createRoot(document.getElementById('root')!);
if (import.meta.env.MODE === 'desktop' && window.top === window &&
    typeof window.__TAURI__?.window?.getCurrentWindow === 'function' && !standaloneExportPayload()) {
    void import('./desktop/Workspace').then(({ DesktopWorkspace }) => root.render(<StrictMode><DesktopWorkspace /></StrictMode>));
} else {
    root.render(<StrictMode><App /></StrictMode>);
}
