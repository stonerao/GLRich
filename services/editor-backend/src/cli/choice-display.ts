import {
  cliChoiceOptionsSchema,
  cliRadioDisplaySchema,
  cliSelectDisplaySchema,
  cliTabDisplaySchema,
  type CliPageDisplayOperation,
} from '@w3d/contracts/schemas';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { optionRecord, optionScalar, readOptionFields } from './display-fields';
import { canSetMediaDataset } from './page-media';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;

export const choiceDisplaySchemas = {
  InputsTab: cliTabDisplaySchema,
  InputsRadioGroup: cliRadioDisplaySchema,
  InputsSelect: cliSelectDisplaySchema,
};

type ChoiceType = keyof typeof choiceDisplaySchemas;
type DisplaySettings = CliPageDisplayOperation['settings'];
export type ChoiceDisplaySettings = Extract<DisplaySettings, { componentType: ChoiceType }>;
type ChoiceOptions = NonNullable<ChoiceDisplaySettings['options']>;
type ChoiceValue = ChoiceOptions[number]['value'];

const selectionField = {
  InputsTab: 'tabLabel',
  InputsRadioGroup: 'currentValue',
  InputsSelect: 'selectValue',
} as const;

export function isChoiceDisplayType(type: string): type is ChoiceType {
  return Object.hasOwn(choiceDisplaySchemas, type);
}

export function isChoiceDisplay(settings: DisplaySettings): settings is ChoiceDisplaySettings {
  return isChoiceDisplayType(settings.componentType);
}

export function usesExternalChoiceOptions(component: DataRecord, type: ChoiceType, option: DataRecord) {
  return !canSetMediaDataset(component) || Boolean(type === 'InputsSelect' && (option.filterOptionsFromPage || optionRecord(option.biQuery).enabled));
}

function usesExternalChoices(component: DataRecord, type: ChoiceType, option: DataRecord) {
  const bindings = optionRecord(component.variableBindings);
  return usesExternalChoiceOptions(component, type, option) || Boolean(bindings[selectionField[type]] || bindings.value);
}

export function readStaticChoiceOptions(value: unknown): ChoiceOptions | undefined {
  const rows = Array.isArray(value) ? value.map(item => {
    const { label, value: candidate } = optionRecord(item);
    return { label, value: candidate };
  }) : value;
  return cliChoiceOptionsSchema.safeParse(rows).data;
}

function readSelection(value: unknown): ChoiceValue[] {
  const values = Array.isArray(value) ? value : [value];
  return values.map(optionScalar).filter((item): item is ChoiceValue => item != null && item !== '');
}

export function readChoiceDisplay(type: ChoiceType, component: DataRecord) {
  const option: DataRecord = { ...defaults[type].option, ...optionRecord(component.option) };
  const fields = Object.fromEntries(Object.entries(choiceDisplaySchemas[type].shape)
    .filter(([key]) => !['componentType', 'options', 'selection', 'selectedLabel'].includes(key)));
  const style = readOptionFields(fields, option);
  if (usesExternalChoices(component, type, option)) {
    return { ...style, componentType: type, choiceSource: 'external' as const };
  }
  const options = readStaticChoiceOptions(option.dataset);
  const source = { ...style, componentType: type, choiceSource: options ? 'static' as const : 'legacy' as const, options };
  if (type === 'InputsTab') {
    return { ...source, selectedLabel: typeof option.tabLabel === 'string' && option.tabLabel || null };
  }
  const value = type === 'InputsRadioGroup' && !Object.hasOwn(option, 'currentValue') ? option.defaultValue : option[selectionField[type]];
  return { ...source, selection: readSelection(value) };
}

function resolveChoices(
  component: DataRecord,
  type: ChoiceType,
  stored: DataRecord,
  replacement: ChoiceOptions | undefined,
  selectionChanged: boolean,
) {
  if (replacement === undefined && !selectionChanged) return;
  const option: DataRecord = { ...defaults[type].option, ...stored };
  if (usesExternalChoices(component, type, option)) {
    throw cliError(422, 'CHOICE_SOURCE_READ_ONLY', '选项或选中值由数据或变量驱动，请通过原来源维护');
  }
  const choices = replacement ?? readStaticChoiceOptions(option.dataset);
  if (!choices) throw cliError(422, 'CHOICE_OPTIONS_REQUIRED', '请随变更提供完整选项，替换旧格式的数据');
  const keys = new Set(choices.map(choice => type === 'InputsTab' ? choice.label : choice.value));
  if (keys.size !== choices.length) {
    throw cliError(422, 'CHOICE_OPTIONS_AMBIGUOUS', type === 'InputsTab' ? '标签页的选项标签必须唯一' : '选项值必须唯一');
  }
  return { choices, keys, option };
}

function validateSelection(selection: ChoiceValue[], keys: Set<ChoiceValue>, multiple: boolean) {
  if ((!multiple && selection.length > 1) || new Set(selection).size !== selection.length || selection.some(value => !keys.has(value))) {
    throw cliError(422, 'CHOICE_SELECTION_INVALID', '请选择当前选项中的值，并符合单选或多选模式');
  }
}

export function patchChoiceDisplay(component: DataRecord, settings: ChoiceDisplaySettings) {
  const stored = optionRecord(component.option);
  if (settings.componentType === 'InputsTab') {
    const { componentType, options, selectedLabel, ...style } = settings;
    const result = resolveChoices(component, componentType, stored, options, selectedLabel !== undefined);
    if (!result) return { ...stored, ...style };
    const selected = selectedLabel === undefined ? result.option.tabLabel : selectedLabel;
    if (selectedLabel != null) validateSelection([selectedLabel], result.keys, false);
    const tabLabel = typeof selected === 'string' && result.keys.has(selected) ? selected : '';
    return { ...stored, ...style, ...(options === undefined ? {} : { dataset: options }), tabLabel };
  }

  const { componentType, options, selection, ...style } = settings;
  const modeChanged = settings.componentType === 'InputsRadioGroup' ? settings.selectMode !== undefined :
    settings.multiple !== undefined || settings.showAll !== undefined;
  const result = resolveChoices(component, componentType, stored, options, selection !== undefined || modeChanged);
  const next: DataRecord = { ...stored, ...style, ...(options === undefined ? {} : { dataset: options }) };
  if (!result) return next;
  const { option, choices, keys } = result;
  const labels = new Map(choices.map(choice => [choice.value, choice.label]));
  if (settings.componentType === 'InputsRadioGroup') {
    const multiple = (settings.selectMode ?? option.selectMode) === 'checkbox';
    const selected = (value: unknown) => selection ?? readSelection(value).filter(candidate => keys.has(candidate));
    if (selection) validateSelection(selection, keys, multiple);
    const radioValue = (values: ChoiceValue[]) => multiple ? values : values[0] ?? '';
    next.defaultValue = radioValue(selected(option.defaultValue));
    const hasCurrent = Object.hasOwn(option, 'currentValue');
    const current = radioValue(selected(hasCurrent ? option.currentValue : option.defaultValue));
    if (hasCurrent) next.currentValue = current;
    next.selectedValue = Array.isArray(current) ? current.join(',') : current;
    next.selectedLabel = readSelection(current).map(value => labels.get(value)).join(',');
  } else {
    const multiple = Boolean(settings.multiple ?? option.multiple);
    const showAll = Boolean(settings.showAll ?? option.showAll);
    if (selection) validateSelection(selection, keys, multiple);
    const candidates = selection ?? readSelection(option.selectValue).filter(value => keys.has(value));
    const selected = !multiple && candidates.length > 1 ? [] : candidates;
    next.selectValue = multiple ? selected : selected[0] ?? (showAll ? '' : null);
    next.filterValueSelected = selected.length > 0;
    next.selectedLabel = selected.map(value => labels.get(value)).join('、');
  }
  return next;
}
