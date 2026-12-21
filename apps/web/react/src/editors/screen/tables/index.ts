import type { ScreenRendererDefinition } from '../types';
import { tableDefaults } from './defaults';
import { loadScreenComponent } from '../load-component';

const LegacyTableRenderer = loadScreenComponent(() => import('./Legacy'), 'LegacyTableRenderer');
const ProTableRenderer = loadScreenComponent(() => import('./Pro'), 'ProTableRenderer');
const BasicTableRenderer = loadScreenComponent(() => import('./basic'), 'BasicTableRenderer');
const DataCardListRenderer = loadScreenComponent(() => import('./cards'), 'DataCardListRenderer');
const TableInspector = loadScreenComponent(() => import('./Inspector'), 'TableInspector');

const definition = (key: keyof typeof tableDefaults, Renderer: ScreenRendererDefinition['Renderer']): ScreenRendererDefinition => ({ ...tableDefaults[key], Renderer, Inspector: TableInspector, hasNativeInteraction: true });
export const tableRenderers = { DataCardList: definition('DataCardList', DataCardListRenderer), TableList: definition('TableList', LegacyTableRenderer), TableScrollBoard: definition('TableScrollBoard', LegacyTableRenderer), TableScrollBoardPro: definition('TableScrollBoardPro', ProTableRenderer), TablesBasic: definition('TablesBasic', BasicTableRenderer) };
