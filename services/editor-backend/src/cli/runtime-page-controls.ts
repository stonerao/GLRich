import { cliRuntimeAnalysisComponentTypeSchema, cliRuntimePageControlTypeSchema, confirmsRuntimeAnalysisAction, resolveBIChartKind,
  type CliRuntimePageControlAction, type CliRuntimePageControlCommand, type CliRuntimePageControlResult,
  type CliRuntimePageControlState, type CliRuntimePageControlType } from '@w3d/contracts/schemas';
import { optionRecord as record } from './display-fields';
import type { CliRuntimeSession, RuntimeReceipt } from './runtime-session';

const choiceControlTypes = ['InputsRadioGroup', 'InputsSelect'] as const;
const analysisTypes = cliRuntimeAnalysisComponentTypeSchema.options;
export const pageControlTypesFor: Record<CliRuntimePageControlCommand['kind'], readonly CliRuntimePageControlType[]> = {
  press: ['InputsButton'], 'choose-tab': ['InputsTab'], 'set-page': ['InputsPagination'], 'set-text': ['InputsInput'],
  'choose-option': choiceControlTypes, 'clear-selection': choiceControlTypes, 'set-options-open': ['InputsSelect'],
  'search-options': ['InputsSelect'], 'load-options-page': ['InputsSelect'],
  'set-analysis-view': analysisTypes.filter(type => type !== 'TablesBasic'), 'set-analysis-page': analysisTypes,
  'set-analysis-order': ['TablesBasic'], 'refresh-analysis': analysisTypes,
  'choose-analysis-value': analysisTypes, 'clear-analysis-selection': analysisTypes,
  'move-analysis-level': ['PivotTable', 'Sunburst', 'ContributionTree'],
};
export function runtimePageControlType(type: string, component: Record<string, unknown>) {
  const known = cliRuntimePageControlTypeSchema.safeParse(type);
  if (!known.success) return;
  if (!cliRuntimeAnalysisComponentTypeSchema.safeParse(type).success) return known.data;
  const option = record(component.option);
  if (option.dataMode !== 'bound' || record(option.biQuery).enabled !== true) return;
  if (type === 'TablesBasic' ? option.analysisMode === 'records' : resolveBIChartKind(type, option.analysisMode)) return known.data;
}

export function allowsPageControl(session: Pick<CliRuntimeSession, 'allowPageControls' | 'allowAnalysisControls'>, type: CliRuntimePageControlType) {
  return cliRuntimeAnalysisComponentTypeSchema.safeParse(type).success ? session.allowAnalysisControls : session.allowPageControls;
}

const rejectionCodes = {
  'state-changed': 'RUNTIME_CONTROL_STATE_CHANGED', 'invalid-choice': 'RUNTIME_CONTROL_INVALID_CHOICE',
  'not-interactable': 'RUNTIME_CONTROL_NOT_INTERACTABLE', 'no-change': 'RUNTIME_CONTROL_NO_CHANGE',
  'selection-required': 'RUNTIME_CONTROL_SELECTION_REQUIRED',
} as const;

function confirmsControlAction(command: CliRuntimePageControlCommand, state: CliRuntimePageControlState) {
  if ('canShowRecords' in state) return confirmsRuntimeAnalysisAction(command, state);
  switch (command.kind) {
    case 'press': return state.componentType === 'InputsButton';
    case 'choose-tab': return state.componentType === 'InputsTab' && command.label === state.label;
    case 'set-page': return state.componentType === 'InputsPagination' && command.page === state.page &&
      (command.pageSize === undefined || command.pageSize === state.pageSize);
    case 'set-text': return state.componentType === 'InputsInput' && !state.truncated && state.value === command.value;
    case 'choose-option': return 'selected' in state && state.selected.includes(command.value) === command.selected;
    case 'clear-selection': return 'selected' in state && state.selected.length === 0;
    case 'set-options-open': return state.componentType === 'InputsSelect' && state.open === command.open;
    case 'search-options': return state.componentType === 'InputsSelect' && state.open && state.optionsSearch === command.search && state.optionsPage === 1;
    case 'load-options-page': return state.componentType === 'InputsSelect' && state.open && state.optionsPage === command.page;
    default: return false;
  }
}

export function pageControlOutcome(action: CliRuntimePageControlAction, type: CliRuntimePageControlType, result: CliRuntimePageControlResult, now: number): Partial<RuntimeReceipt> {
  const write = action.type === 'preview.control.act';
  const invalid = { status: write ? 'unconfirmed' : 'failed', code: 'RUNTIME_CONTROL_RESULT_INVALID' } as const;
  if (!('control' in result)) return result.reason === 'unconfirmed'
    ? { status: 'unconfirmed', code: 'RUNTIME_CONTROL_UNCONFIRMED' }
    : { status: 'failed', code: 'RUNTIME_CONTROL_UNAVAILABLE', browserApplied: false };
  const { control } = result;
  if (control.state.componentType !== type) return invalid;
  const observedControl = { ...control, componentId: action.componentId };
  if (!result.ok) {
    if (!write || (control.version !== action.expectedVersion) !== (result.reason === 'state-changed')) return invalid;
    return { status: 'failed', code: rejectionCodes[result.reason], runtimeExecuted: true, browserApplied: false, observedControl };
  }
  if (write) {
    if (result.previousVersion !== action.expectedVersion || control.version === action.expectedVersion ||
        !confirmsControlAction(action.command, control.state)) return invalid;
  } else if (result.previousVersion !== undefined) return invalid;
  return { status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: write, observedControl };
}
