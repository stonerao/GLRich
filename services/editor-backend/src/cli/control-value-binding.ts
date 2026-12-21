import { createVariableKey, type VariableRef, type VariableType } from '@w3d/variables';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { readStaticChoiceOptions, usesExternalChoiceOptions } from './choice-display';
import { optionRecord } from './display-fields';

type DataRecord = Record<string, unknown>;

const fields = {
  InputsInput: 'dataset',
  InputsTab: 'tabLabel',
  InputsPagination: 'pageValue',
  InputsRadioGroup: 'currentValue',
  InputsSelect: 'selectValue',
} as const;

export function isValueBindableControl(type: string): type is keyof typeof fields {
  return Object.hasOwn(fields, type);
}

export function controlValueBinding(component: DataRecord) {
  const type = String(optionRecord(component.chartConfig).key || component.key || '');
  if (isValueBindableControl(type)) {
    return { field: fields[type], acceptedTypes: acceptedTypes(type, component) };
  }
}

function acceptedTypes(type: keyof typeof fields, component: DataRecord): VariableType[] {
  if (type === 'InputsInput') return Number(optionRecord(component.request).requestDataType ?? 0) === 0 ? ['string'] : [];
  if (type === 'InputsTab') return ['string'];
  if (type === 'InputsPagination') return ['number'];

  const option: DataRecord = { ...defaults[type].option, ...optionRecord(component.option) };
  if (usesExternalChoiceOptions(component, type, option)) return [];
  const options = readStaticChoiceOptions(option.dataset);
  if (!options) return [];
  if (type === 'InputsSelect' ? option.multiple : option.selectMode === 'checkbox') return ['array'];
  const valueType = typeof options[0]?.value;
  return (valueType === 'string' || valueType === 'number' || valueType === 'boolean') &&
    options.every(({ value }) => typeof value === valueType) ? [valueType] : [];
}

export function matchesControlVariable(source: unknown, variable: VariableRef) {
  const binding = optionRecord(source);
  if (binding.type !== 'variable') return false;
  const ref = optionRecord(binding.ref);
  if (typeof ref.name === 'string') {
    return (ref.scope ?? 'page') === variable.scope && ref.name === variable.name && (ref.ownerId || '') === (variable.ownerId || '');
  }
  const raw = binding.sourceValue ?? binding.value;
  return raw === createVariableKey(variable.scope, variable.ownerId, variable.name) || (!variable.ownerId && raw === variable.name);
}
