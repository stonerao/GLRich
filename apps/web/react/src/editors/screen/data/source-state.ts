import { type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { componentAnalysisKind } from '../charts/analysis/kinds';

const tableKeys = new Set(['TablesBasic', 'TableList', 'TableScrollBoard', 'TableScrollBoardPro', 'DataCardList']);
const monitorKeys = new Set(['EntityTree', 'StatusMatrix', 'EventFeed', 'StatusIndicator', 'VideoWall']);
const keyOf = (component: ScreenComponent) => component.key || component.chartConfig?.key || '';

export function hasExplicitSourceState(component: ScreenComponent) {
    return tableKeys.has(keyOf(component)) || monitorKeys.has(keyOf(component)) || Boolean(componentAnalysisKind(keyOf(component), component.option));
}

export function isPausedSource(component: ScreenComponent) {
    if (!['pending', 'sample'].includes(String(component.option.dataMode))) return false;
    return (tableKeys.has(keyOf(component)) && component.option.tableSourcePaused === true) ||
        (monitorKeys.has(keyOf(component)) && component.option.monitorSourcePaused === true) ||
        (Boolean(componentAnalysisKind(keyOf(component), component.option)) && component.option.analysisSourcePaused === true);
}

export function isPausedTableSample(component: ScreenComponent) {
    return tableKeys.has(keyOf(component)) && component.option.tableSourcePaused === true && component.option.dataMode === 'sample';
}

export function sourceStateChanged(current: DataRecord, base: DataRecord) {
    return current.dataMode !== base.dataMode || current.sourceMode !== base.sourceMode || current.analysisSourcePaused !== base.analysisSourcePaused ||
        current.tableSourcePaused !== base.tableSourcePaused || current.monitorSourcePaused !== base.monitorSourcePaused || current.analysisMode !== base.analysisMode;
}

export function activateExplicitSource(component: ScreenComponent) {
    const option = component.option, key = keyOf(component);
    if (componentAnalysisKind(key, option) || monitorKeys.has(key) || ['TablesBasic', 'TableScrollBoardPro'].includes(key) || Object.hasOwn(option, 'dataMode') || option.tableSourcePaused === true) option.dataMode = 'bound';
    delete option.analysisSourcePaused;
    delete option.tableSourcePaused;
    delete option.monitorSourcePaused;
}
