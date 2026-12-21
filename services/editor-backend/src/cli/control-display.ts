import {
  cliButtonDisplaySchema,
  cliInputDisplaySchema,
  cliPaginationDisplaySchema,
  type CliPageDisplayOperation,
} from '@w3d/contracts/schemas';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { optionScalar, readOptionFields } from './display-fields';

type DataRecord = Record<string, unknown>;

export const controlDisplaySchemas = {
  InputsButton: cliButtonDisplaySchema,
  InputsInput: cliInputDisplaySchema,
  InputsPagination: cliPaginationDisplaySchema,
};

type ControlType = keyof typeof controlDisplaySchemas;
type DisplaySettings = CliPageDisplayOperation['settings'];
export type ControlDisplaySettings = Extract<DisplaySettings, { componentType: ControlType }>;

export function isControlDisplayType(type: string): type is ControlType {
  return Object.hasOwn(controlDisplaySchemas, type);
}

export function isControlDisplay(settings: DisplaySettings): settings is ControlDisplaySettings {
  return isControlDisplayType(settings.componentType);
}

export function readControlDisplay(type: ControlType, source: DataRecord) {
  const option: DataRecord = { ...defaults[type].option, ...source };
  if (type === 'InputsInput') {
    return { componentType: type, defaultValue: String(option.dataset ?? '') };
  }
  if (type === 'InputsPagination') {
    return {
      componentType: type,
      openingPage: optionScalar(option.pageValue),
      pageCount: optionScalar(option.dataset),
      pageSize: optionScalar(option.pageSize),
    };
  }
  const { componentType: _type, subrouteMenu, ...fields } = cliButtonDisplaySchema.shape;
  const settings = readOptionFields(fields, option);
  return {
    ...settings,
    componentType: type,
    subrouteMenu: subrouteMenu.safeParse(option.subrouteMenu).data,
    textColorEnd: settings.textColorEnd || null,
    hoverTextColorEnd: settings.hoverTextColorEnd || null,
  };
}

const activeColorFields = {
  hoverTextColor: 'activeTextColor',
  hoverTextColorEnd: 'activeTextColorEnd',
  hoverTextColorAngle: 'activeTextColorAngle',
  hoverBgColor: 'activeBgColor',
  hoverBorderColor: 'activeBorderColor',
} as const;

export function patchControlDisplay(option: DataRecord, settings: ControlDisplaySettings) {
  if (settings.componentType === 'InputsInput') {
    return { ...option, dataset: settings.defaultValue };
  }
  if (settings.componentType === 'InputsPagination') {
    const { openingPage, pageCount, pageSize } = settings;
    return {
      ...option,
      ...(openingPage === undefined ? {} : { pageValue: openingPage }),
      ...(pageCount === undefined ? {} : { dataset: pageCount }),
      ...(pageSize === undefined ? {} : { pageSize }),
    };
  }

  const { componentType: _type, textColorEnd, hoverTextColorEnd, ...fields } = settings;
  const patch: DataRecord = { ...fields };
  if (textColorEnd !== undefined) patch.textColorEnd = textColorEnd ?? '';
  if (hoverTextColorEnd !== undefined) patch.hoverTextColorEnd = hoverTextColorEnd ?? '';
  for (const [hover, active] of Object.entries(activeColorFields)) {
    if (Object.hasOwn(patch, hover)) patch[active] = patch[hover];
  }
  return { ...option, ...patch };
}
