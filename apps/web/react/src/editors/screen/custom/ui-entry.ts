import * as UI from '@w3d/ui';

declare global { interface Window { __GLRICH_CUSTOM_UI__: typeof UI } }
window.__GLRICH_CUSTOM_UI__ = UI;
