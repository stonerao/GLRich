import {
  cliDialDisplaySchema, cliIndicatorDisplaySchema, cliPieCircleDisplaySchema, cliProcessDisplaySchema,
  cliWaterPoloDisplaySchema, type CliPageDisplayOperation,
} from '@w3d/contracts/schemas';
import { z } from 'zod';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { optionRecord as record, optionScalar } from './display-fields';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Settings = CliPageDisplayOperation['settings'];

export const metricDisplaySchemas = {
  IndicatorCard: cliIndicatorDisplaySchema, Dial: cliDialDisplaySchema, Process: cliProcessDisplaySchema,
  PieCircle: cliPieCircleDisplaySchema, WaterPolo: cliWaterPoloDisplaySchema,
};
type MetricType = keyof typeof metricDisplaySchemas;
export type MetricDisplaySettings = Extract<Settings, { componentType: MetricType }>;
type SeriesMetric = 'Dial' | 'PieCircle' | 'WaterPolo';

export function isMetricDisplayType(type: string): type is MetricType {
  return Object.hasOwn(metricDisplaySchemas, type);
}

export function isMetricDisplay(settings: Settings): settings is MetricDisplaySettings {
  return isMetricDisplayType(settings.componentType);
}

function readFields(shape: Record<string, z.ZodType>, source: DataRecord, fallback: DataRecord = {}): DataRecord {
  return Object.fromEntries(Object.entries(shape).map(([key, field]) => {
    const inner = field instanceof z.ZodOptional ? field.unwrap() : field;
    return [key, inner instanceof z.ZodObject
      ? readFields(inner.shape, record(source[key]), record(fallback[key]))
      : optionScalar(Object.hasOwn(source, key) ? source[key] : fallback[key])];
  }));
}

function mergeOptions(option: DataRecord, patch: DataRecord): DataRecord {
  const next = { ...option };
  for (const [key, value] of Object.entries(patch)) {
    next[key] = value && typeof value === 'object' && !Array.isArray(value)
      ? mergeOptions(record(option[key]), record(value)) : value;
  }
  return next;
}

function firstSeries(option: DataRecord) {
  return record(Array.isArray(option.series) ? option.series[0] : option.series);
}

function setFirstSeries(option: DataRecord, type: SeriesMetric, patch: DataRecord) {
  if (!Object.keys(patch).length) return;
  const previous = firstSeries(option);
  const { data: _sample, ...defaultSeries } = defaults[type].option.series[0];
  const next = mergeOptions(Object.keys(previous).length ? previous : defaultSeries, patch);
  option.series = Array.isArray(option.series) ? [next, ...option.series.slice(1)] : option.series ? next : [next];
}

function pieCenter(option: DataRecord) {
  const fallback = defaults.PieCircle.option.centerLabel;
  const label = record(option.centerLabel);
  if (option.centerLabel) return { ...fallback, ...label };
  const title = record(option.title);
  return {
    ...fallback, left: title.left ?? fallback.left, top: title.top ?? fallback.top,
    textStyle: { ...fallback.textStyle, ...record(title.textStyle) },
  };
}

export function readMetricDisplay(type: MetricType, source: DataRecord) {
  const { componentType: _type, ...fields } = metricDisplaySchemas[type].shape;
  const option = { ...defaults[type].option, ...source };
  if (type === 'Dial') {
    const series = firstSeries(source);
    const dialShape = source.dialShape ?? defaults.Dial.option.dialShape;
    return { ...readFields(fields, { ...series, dialShape }, defaults.Dial.option.series[0]), componentType: type };
  }
  if (type === 'WaterPolo') {
    const fallback = { ...defaults[type].option, ...defaults[type].option.series[0] };
    return { ...readFields(fields, { ...firstSeries(source), ...source }, fallback), componentType: type };
  }
  if (type === 'PieCircle') {
    const circleShape = { ...defaults.PieCircle.option.circleShape, ...record(source.circleShape) };
    return { ...readFields(fields, { ...option, circleShape, centerLabel: pieCenter(source) }), componentType: type };
  }
  return { ...readFields(fields, option), componentType: type };
}

function patchDial(option: DataRecord, { dialShape, ...series }: Omit<Extract<MetricDisplaySettings, { componentType: 'Dial' }>, 'componentType'>) {
  const previous = firstSeries(option), patch: DataRecord = {};
  if (dialShape !== undefined && dialShape !== (option.dialShape ?? defaults.Dial.option.dialShape)) {
    const half = dialShape === 'half';
    Object.assign(patch, { startAngle: half ? 180 : 225, endAngle: half ? 0 : -45, center: ['50%', half ? '70%' : '55%'] });
    option.dialShape = dialShape;
  }
  if (series.min !== undefined || series.max !== undefined) {
    const base = defaults.Dial.option.series[0];
    const min = series.min ?? Number(previous.min ?? base.min), max = series.max ?? Number(previous.max ?? base.max);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
      throw cliError(422, 'INVALID_ARGUMENT', '仪表盘最小值须小于最大值');
    }
  }
  if (series.progress?.width !== undefined && series.progress.width !== record(previous.progress).width) {
    patch.axisLine = { lineStyle: { width: series.progress.width } };
  }
  setFirstSeries(option, 'Dial', { ...patch, ...series });
}

export function patchMetricDisplay(option: DataRecord, settings: MetricDisplaySettings): DataRecord {
  const next = { ...option };
  if (settings.componentType === 'Dial') {
    const { componentType: _type, ...fields } = settings;
    patchDial(next, fields);
    return next;
  }
  if (settings.componentType === 'PieCircle') {
    const { componentType: _type, circleShape, centerLabel, ...fields } = settings;
    if (circleShape) {
      next.circleShape = { ...defaults.PieCircle.option.circleShape, ...record(option.circleShape), ...circleShape };
      if (circleShape.startAngle !== undefined && Object.keys(firstSeries(option)).length) {
        setFirstSeries(next, 'PieCircle', { startAngle: circleShape.startAngle });
      }
    }
    if (centerLabel) next.centerLabel = mergeOptions(pieCenter(option), centerLabel);
    return { ...next, ...fields };
  }
  if (settings.componentType === 'WaterPolo') {
    const { componentType: _type, displayType, maxValue, valueAnimation, shakeAnimation, ...series } = settings;
    setFirstSeries(next, 'WaterPolo', series);
    if (displayType !== undefined) next.displayType = displayType;
    if (maxValue !== undefined) next.maxValue = maxValue;
    if (valueAnimation !== undefined) next.valueAnimation = valueAnimation;
    if (shakeAnimation !== undefined) next.shakeAnimation = shakeAnimation;
    return next;
  }
  const { componentType: _type, ...fields } = settings;
  return { ...next, ...fields };
}
