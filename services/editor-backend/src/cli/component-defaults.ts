import { componentSummary, publicComponentEntries, type ComponentCatalogEntry } from '../component-catalog/catalog';
import { z } from 'zod';
import { cliChartQuerySettingsSchema, cliComparisonSettingsSchema, cliStaticPageDataSchema, cliTableAnalysisSettingsSchema } from '@w3d/contracts/schemas';
import definitions from '../component-catalog/cli-defaults.generated.json';
import { cliError } from './protocol';
import { dataBindingChannels } from './data-binding';
import { pageMediaSlots } from './page-media';
import { componentDisplaySchema } from './page-display';
import { comparisonChannels, supportsComparison } from './page-comparison';
import { isTextDisplayType } from './text-display';
import { isValueBindableControl } from './control-value-binding';
import { chartQueryKind } from './page-chart-query';

const publicTypes = new Set(
  publicComponentEntries.filter(({ metadata }) => !metadata.disabled).map(({ metadata }) => metadata.key),
);
const addable = new Map<string, Record<string, unknown>>(
  Object.entries(definitions).filter(([key]) => publicTypes.has(key)),
);

export function canEditStaticText(component: Record<string, unknown>, type: string) {
  const request = component.request as { requestDataType?: unknown } | null | undefined;
  return isTextDisplayType(type) && Number(request?.requestDataType ?? 0) === 0;
}

export function cliComponentSummary(entry: ComponentCatalogEntry) {
  return { ...componentSummary(entry), addable: addable.has(entry.metadata.key) };
}

export function cliComponentSchema(entry: ComponentCatalogEntry) {
  const type = entry.metadata.key;
  const defaults = addable.get(type);
  const fields = isTextDisplayType(type) ? ['hidden', 'opacity', 'text'] : ['hidden', 'opacity'];
  const modelChannels = dataBindingChannels(type);
  const mediaSlots = pageMediaSlots(type);
  const display = componentDisplaySchema(type);
  const comparison = supportsComparison(type);
  const chartKind = chartQueryKind(type);
  const chartQuery = chartKind && cliChartQuerySettingsSchema.options.find(schema => schema.shape.kind.safeParse(chartKind).success);
  const staticData = cliStaticPageDataSchema.options.find(schema => schema.shape.componentType.safeParse(type).success);
  const variableField = isValueBindableControl(type) ? 'value' : isTextDisplayType(type) ? 'dataset' : undefined;
  return {
    ...cliComponentSummary(entry),
    capability: entry.capability,
    writableOperations: [
      'page.component.rename', 'page.component.update',
      ...(defaults ? ['page.component.add'] : []),
      ...(modelChannels.length ? ['page.component.bind-model', 'page.component.bind-data-access', 'page.component.unbind-data'] : []),
      ...(mediaSlots.length ? ['page.media.bind'] : []),
      ...(['Video', 'FlvPlayer'].includes(type) ? ['page.media.set-stream'] : []),
      ...(display ? ['page.component.configure-display'] : []),
      ...(comparison ? ['page.component.configure-comparison'] : []),
      ...(type === 'TablesBasic' ? ['page.component.configure-table-analysis', 'page.component.configure-table-query'] : []),
      ...(chartQuery ? ['page.component.configure-chart-query'] : []),
      ...(staticData ? ['page.component.set-static-data'] : []),
      ...(variableField ? ['page.variable.bind'] : []),
    ],
    writableProperties: fields,
    ...(variableField ? { variableBindableFields: [variableField] } : {}),
    ...(modelChannels.length ? { modelChannels } : {}),
    ...(mediaSlots.length ? { mediaSlots } : {}),
    ...(display ? { displaySettingsSchema: z.toJSONSchema(display, { io: 'input' }) } : {}),
    ...(comparison ? { comparisonChannels, comparisonSettingsSchema: z.toJSONSchema(cliComparisonSettingsSchema, { io: 'input' }) } : {}),
    ...(type === 'TablesBasic' ? { tableAnalysisSettingsSchema: z.toJSONSchema(cliTableAnalysisSettingsSchema, { io: 'input' }) } : {}),
    ...(chartQuery ? { chartQuerySettingsSchema: z.toJSONSchema(chartQuery, { io: 'input' }) } : {}),
    ...(staticData ? { staticDataSchema: z.toJSONSchema(staticData, { io: 'input' }) } : {}),
    ...(defaults ? { defaults: { attr: defaults.attr, option: defaults.option } } : {}),
  };
}

export function assertAddable(type: string) {
  const defaults = addable.get(type);
  if (!defaults) throw cliError(422, 'COMPONENT_TYPE_UNAVAILABLE', '该组件类型尚未开放 CLI 添加');
  return defaults;
}
