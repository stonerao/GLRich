import { cliCartesianDisplaySchema, cliPieDisplaySchema, cliTableDisplaySchema, type CliPageDisplayOperation } from '@w3d/contracts/schemas';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';
import { isSpecialDisplay, isSpecialDisplayType, patchSpecialDisplay, readSpecialDisplay, specialDisplaySchemas, type SpecialDisplaySettings } from './page-special-display';
import { isTextDisplay, isTextDisplayType, patchTextDisplay, readTextDisplay, textDisplaySchemas, type TextDisplaySettings } from './text-display';
import { isMediaDisplay, isMediaDisplayType, mediaDisplaySchemas, patchMediaDisplay, readMediaDisplay, type MediaDisplaySettings } from './media-display';
import {
  controlDisplaySchemas, isControlDisplay, isControlDisplayType, patchControlDisplay, readControlDisplay, type ControlDisplaySettings,
} from './control-display';
import {
  choiceDisplaySchemas, isChoiceDisplay, isChoiceDisplayType, patchChoiceDisplay, readChoiceDisplay, type ChoiceDisplaySettings,
} from './choice-display';
import {
  isMetricDisplay, isMetricDisplayType, metricDisplaySchemas, patchMetricDisplay, readMetricDisplay, type MetricDisplaySettings,
} from './metric-display';

type DataRecord = Record<string, unknown>;
type Settings = CliPageDisplayOperation['settings'];
type ChartSettings = Exclude<Settings,
  { componentType: 'TablesBasic' } | TextDisplaySettings | MediaDisplaySettings | ControlDisplaySettings | ChoiceDisplaySettings | MetricDisplaySettings | SpecialDisplaySettings>;
type AxisSettings = NonNullable<Extract<ChartSettings, { xAxis?: object }>['xAxis']>;

const schemas = {
  BarCommon: cliCartesianDisplaySchema, LineCommon: cliCartesianDisplaySchema,
  PieCommon: cliPieDisplaySchema, TablesBasic: cliTableDisplaySchema, ...textDisplaySchemas, ...mediaDisplaySchemas,
  ...controlDisplaySchemas, ...choiceDisplaySchemas, ...metricDisplaySchemas, ...specialDisplaySchemas,
};
const tableDefaults = defaults.TablesBasic.option;
const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const primary = (value: unknown) => record(Array.isArray(value) ? value[0] : value);
const bool = (value: unknown) => typeof value === 'boolean' ? value : undefined;
const text = (value: unknown) => typeof value === 'string' ? value : undefined;
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;

export function componentDisplaySchema(type: string) {
  return Object.hasOwn(schemas, type) ? schemas[type as keyof typeof schemas] : undefined;
}

function isSupported(type: string, option: DataRecord) {
  return Boolean(componentDisplaySchema(type)) && !(['LineCommon', 'IndicatorCard'].includes(type) && option.comparisonMode === 'period') &&
    !(type === 'TablesBasic' && ['records', 'detail', 'quality'].includes(String(option.analysisMode)));
}

function readAxis(value: unknown) {
  const axis = primary(value);
  return { show: bool(axis.show), name: text(axis.name), labels: bool(record(axis.axisLabel).show), gridLines: bool(record(axis.splitLine).show) };
}

export function readPageDisplay(type: string, component: DataRecord) {
  const option = record(component.option);
  if (!isSupported(type, option)) return;
  if (isTextDisplayType(type)) return readTextDisplay(type, option);
  if (isMediaDisplayType(type)) return readMediaDisplay(type, option);
  if (isControlDisplayType(type)) return readControlDisplay(type, option);
  if (isChoiceDisplayType(type)) return readChoiceDisplay(type, component);
  if (isMetricDisplayType(type)) return readMetricDisplay(type, option);
  if (isSpecialDisplayType(type)) return readSpecialDisplay(type, option);
  if (type === 'TablesBasic') {
    const pagination = { ...tableDefaults.pagination, ...record(option.pagination) }, style = { ...tableDefaults.style, ...record(option.style) };
    const alignment = option.align ?? tableDefaults.align;
    return { componentType: type, alignment: text(alignment), openingPage: finite(pagination.page), pageSize: finite(pagination.pageSize),
      search: (option.inputShow ?? tableDefaults.inputShow) !== 'none', striped: style.striped === 'on',
      rowLines: style.singleColumn === 'off', columnLines: style.singleLine === 'off', fontSize: finite(style.fontSize) };
  }
  const title = primary(option.title), legend = primary(option.legend), tooltip = primary(option.tooltip);
  const display = { componentType: type, renderer: option.renderer === 'svg' || option.renderer === 'canvas' ? option.renderer : 'inherit',
    title: { show: bool(title.show), text: text(title.text) }, tooltip: { show: bool(tooltip.show) },
    legend: { show: bool(legend.show), orient: text(legend.orient) } };
  return type === 'PieCommon'
    ? { ...display, shape: option.type === 'nomal' ? 'regular' : option.type === 'rose' ? 'rose' : 'ring' }
    : { ...display, xAxis: readAxis(option.xAxis), yAxis: readAxis(option.yAxis),
      showValueLabels: bool(record(primary(option.series).label).show) };
}

function patchPrimary(option: DataRecord, key: string, patch: DataRecord | undefined) {
  if (!patch || !Object.keys(patch).length) return;
  const source = option[key], updated = { ...primary(source), ...patch };
  option[key] = Array.isArray(source) ? [updated, ...source.slice(1)] : updated;
}

function patchAxis(option: DataRecord, key: 'xAxis' | 'yAxis', settings: AxisSettings | undefined) {
  if (!settings) return;
  const { labels, gridLines, ...axisPatch } = settings;
  const current = primary(option[key]);
  patchPrimary(option, key, {
    ...axisPatch,
    ...(labels === undefined ? {} : { axisLabel: { ...record(current.axisLabel), show: labels } }),
    ...(gridLines === undefined ? {} : { splitLine: { ...record(current.splitLine), show: gridLines } }),
  });
}

function patchDisplay(component: DataRecord, settings: Settings) {
  const current = record(component.option);
  if (isTextDisplay(settings)) return patchTextDisplay(current, settings);
  if (isMediaDisplay(settings)) return patchMediaDisplay(current, settings);
  if (isControlDisplay(settings)) return patchControlDisplay(current, settings);
  if (isChoiceDisplay(settings)) return patchChoiceDisplay(component, settings);
  if (isMetricDisplay(settings)) return patchMetricDisplay(current, settings);
  if (isSpecialDisplay(settings)) return patchSpecialDisplay(current, settings);
  const option = { ...current };
  if (settings.componentType === 'TablesBasic') {
    const { alignment, openingPage, pageSize, search, striped, rowLines, columnLines, fontSize } = settings;
    if (alignment !== undefined) option.align = alignment;
    if (search !== undefined) option.inputShow = search ? 'flex' : 'none';
    if (openingPage !== undefined || pageSize !== undefined) {
      option.pagination = { ...record(option.pagination), ...(openingPage !== undefined ? { page: openingPage } : {}), ...(pageSize !== undefined ? { pageSize } : {}) };
    }
    const style = {
      ...(striped === undefined ? {} : { striped: striped ? 'on' : 'off' }),
      ...(rowLines === undefined ? {} : { singleColumn: rowLines ? 'off' : 'on' }),
      ...(columnLines === undefined ? {} : { singleLine: columnLines ? 'off' : 'on' }),
      ...(fontSize === undefined ? {} : { fontSize }),
    };
    if (Object.keys(style).length) option.style = { ...record(option.style), ...style };
    return option;
  }
  const { renderer, title, tooltip, legend } = settings;
  if (renderer === 'inherit') delete option.renderer;
  else if (renderer !== undefined) option.renderer = renderer;
  patchPrimary(option, 'title', title);
  patchPrimary(option, 'tooltip', tooltip);
  patchPrimary(option, 'legend', legend);
  if (settings.componentType === 'PieCommon') {
    if (settings.shape !== undefined) {
      option.type = settings.shape === 'regular' ? 'nomal' : settings.shape;
      patchPrimary(option, 'series', { radius: settings.shape === 'ring' ? ['40%', '65%'] : '70%', roseType: settings.shape === 'rose' ? 'radius' : false });
    }
  } else {
    patchAxis(option, 'xAxis', settings.xAxis);
    patchAxis(option, 'yAxis', settings.yAxis);
    if (settings.showValueLabels !== undefined) {
      const updateLabel = (value: unknown) => {
        const series = record(value);
        return { ...series, label: { ...record(series.label), show: settings.showValueLabels } };
      };
      if (Array.isArray(option.series)) option.series = option.series.map(updateLabel);
      else if (option.series) option.series = updateLabel(option.series);
    }
  }
  return option;
}

type DisplaySnapshot = NonNullable<ReturnType<typeof readPageDisplay>>;
export type PageDisplayChange = {
  kind: 'page-display'; id: string; type: string; settings: Settings; previousHash: string;
  previous: DisplaySnapshot; next: DisplaySnapshot;
};

export function planPageDisplay(id: string, type: string, component: DataRecord, settings: Settings): PageDisplayChange | undefined {
  const previous = type === settings.componentType ? readPageDisplay(type, component) : undefined;
  if (!previous) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '当前组件类型或模式不支持该显示配置');
  const option = record(component.option), previousHash = projectRequestHash(option);
  const patched = patchDisplay(component, settings);
  if (projectRequestHash(patched) === previousHash) return;
  const next = readPageDisplay(type, { ...component, option: patched })!;
  component.option = patched;
  return { kind: 'page-display', id, type, settings, previousHash, previous, next };
}

export function applyPageDisplay(component: DataRecord, change: PageDisplayChange) {
  const option = record(component.option);
  if (projectRequestHash(option) !== change.previousHash) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '图层配置已变化，请重新预检');
  component.option = patchDisplay(component, change.settings);
}
