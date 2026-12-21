import {
  cliTextAffixSchema, cliTextBarrageDisplaySchema, cliTextCommonDisplaySchema, cliTextGradientDisplaySchema,
  cliTextGradientFieldsSchema, cliTextLinkSchema, cliTextParagraphDisplaySchema, type CliPageDisplayOperation,
} from '@w3d/contracts/schemas';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { optionRecord as record, readOptionFields as readFields, optionScalar as scalar } from './display-fields';

type DataRecord = Record<string, unknown>;
export const textDisplaySchemas = {
  TextCommon: cliTextCommonDisplaySchema, TextParagraph: cliTextParagraphDisplaySchema,
  TextGradient: cliTextGradientDisplaySchema, TextBarrage: cliTextBarrageDisplaySchema,
};
type TextDisplayType = keyof typeof textDisplaySchemas;
type DisplaySettings = CliPageDisplayOperation['settings'];
export type TextDisplaySettings = Extract<DisplaySettings, { componentType: TextDisplayType }>;
type TextAffix = NonNullable<Extract<TextDisplaySettings, { componentType: 'TextCommon' }>['prefix']>;
type AffixSide = 'prefix' | 'suffix';

export function isTextDisplayType(type: string): type is TextDisplayType {
  return Object.hasOwn(textDisplaySchemas, type);
}

export function isTextDisplay(settings: DisplaySettings): settings is TextDisplaySettings {
  return isTextDisplayType(settings.componentType);
}

const affixKey = (side: AffixSide, key: string) => side + key[0].toUpperCase() + key.slice(1);

function readAffix(option: DataRecord, side: AffixSide) {
  return Object.fromEntries(Object.keys(cliTextAffixSchema.shape).map(key => {
    const value = scalar(option[affixKey(side, key)]);
    return [key, key === 'colorEnd' && value === '' ? null : value];
  }));
}

function patchAffix(side: AffixSide, patch: TextAffix | undefined) {
  return Object.fromEntries(Object.entries(patch ?? {}).map(([key, value]) => [
    affixKey(side, key), key === 'colorEnd' && value === null ? '' : value,
  ]));
}

export function readTextDisplay(type: TextDisplayType, source: DataRecord) {
  const option: DataRecord = { ...defaults[type].option, ...source };
  const { componentType: _type, ...fields } = textDisplaySchemas[type].shape;
  const settings = readFields(fields, option);
  if (type === 'TextCommon' || type === 'TextParagraph') {
    if (settings.textAlign === 'start') settings.textAlign = 'left';
    if (settings.textAlign === 'end') settings.textAlign = 'right';
  }
  if (type === 'TextCommon') {
    settings.prefix = readAffix(option, 'prefix');
    settings.suffix = readAffix(option, 'suffix');
    const rawLink = option.link ? String(option.linkHead || '') + String(option.link) : '';
    settings.link = cliTextLinkSchema.safeParse(rawLink).data ?? null;
    if (rawLink && settings.link === null) settings.hasLegacyLink = true;
    if (settings.fontColorEnd === '') settings.fontColorEnd = null;
  }
  if (type === 'TextGradient') {
    settings.fontSize = scalar(option.size);
    settings.gradient = readFields(cliTextGradientFieldsSchema.shape, { ...defaults.TextGradient.option.gradient, ...record(source.gradient) });
  }
  return { ...settings, componentType: type };
}

export function patchTextDisplay(option: DataRecord, settings: TextDisplaySettings) {
  if (settings.componentType === 'TextCommon') {
    const { componentType: _type, prefix, suffix, fontColorEnd, link, ...fields } = settings;
    const url = link ? new URL(link) : null;
    const linkHead = url ? url.protocol + '//' : '';
    const linkFields = url ? { linkHead, link: url.href.slice(linkHead.length) } : link === null ? { link: '' } : {};
    return {
      ...option, ...fields, ...linkFields, ...patchAffix('prefix', prefix), ...patchAffix('suffix', suffix),
      ...(fontColorEnd === undefined ? {} : { fontColorEnd: fontColorEnd ?? '' }),
    };
  }
  if (settings.componentType === 'TextGradient') {
    const { fontSize, gradient } = settings;
    return {
      ...option, ...(fontSize === undefined ? {} : { size: fontSize }),
      ...(gradient ? { gradient: { ...record(option.gradient), ...gradient } } : {}),
    };
  }
  const { componentType: _type, ...fields } = settings;
  return { ...option, ...fields };
}
