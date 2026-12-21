import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import * as cards from '../components/Tables/Tables/DataCardList/defaults';
import * as rank from '../components/Tables/Tables/TableList/defaults';
import * as board from '../components/Tables/Tables/TableScrollBoard/defaults';
import * as pro from '../components/Tables/Tables/TableScrollBoardPro/defaults';
import * as basic from '../components/Tables/Tables/TablesBasic/defaults';

export const tableDefaults = { DataCardList: cards, TableList: rank, TableScrollBoard: board, TableScrollBoardPro: pro, TablesBasic: basic };
export function tableComponent(component: ScreenComponent): ScreenComponent {
    const key = (component.key || component.chartConfig?.key) as keyof typeof tableDefaults, defaults = tableDefaults[key].option;
    const option: DataRecord = { ...defaults, ...component.option };
    for (const field of ['pagination', 'style', 'paginationButton', 'paginationIndicator', 'cardStyle', 'activeConfig', 'rowClick']) if (Object.hasOwn(defaults, field)) option[field] = { ...record(record(defaults)[field]), ...record(component.option[field]) };
    if (key === 'TablesBasic' && component.option.dataMode === undefined && (component.option.analysisMode === undefined || component.option.analysisMode === 'legacy')) option.dataMode = 'bound';
    if (!Object.hasOwn(component.option, 'dataset') && ['bound', 'pending'].includes(String(option.dataMode))) option.dataset = null;
    return { ...component, option };
}
