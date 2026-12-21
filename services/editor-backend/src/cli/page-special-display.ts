import { cliEntityTreeDisplaySchema, cliStationDisposalDisplaySchema, cliStationDomainDisplaySchema, cliStationEmergencyDisplaySchema, cliStationOperationsDisplaySchema, cliStationOverviewDisplaySchema, cliSvgMapDisplaySchema, cliWaterSystemDisplaySchema, cliW3DEditorDisplaySchema, type CliPageDisplayOperation } from '@w3d/contracts/schemas';
import { optionRecord as record } from './display-fields';

export const specialDisplaySchemas = {
  SvgMap3D: cliSvgMapDisplaySchema, EntityTree: cliEntityTreeDisplaySchema,
  StationOverviewPanel: cliStationOverviewDisplaySchema, W3DEditor: cliW3DEditorDisplaySchema,
  WaterSystemMonitor: cliWaterSystemDisplaySchema,
  StationDomainMonitor: cliStationDomainDisplaySchema,
  StationDisposalCenter: cliStationDisposalDisplaySchema,
  StationEmergencyCenter: cliStationEmergencyDisplaySchema,
  StationOperations: cliStationOperationsDisplaySchema,
};
type SpecialType = keyof typeof specialDisplaySchemas;
type Settings = CliPageDisplayOperation['settings'];
export type SpecialDisplaySettings = Extract<Settings, { componentType: SpecialType }>;
type DataRecord = Record<string, unknown>;

export function isSpecialDisplayType(type: string): type is SpecialType {
  return Object.hasOwn(specialDisplaySchemas, type);
}

export function isSpecialDisplay(settings: Settings): settings is SpecialDisplaySettings {
  return isSpecialDisplayType(settings.componentType);
}

const drillType = { none: '0', singleClick: '1', doubleClick: '2' } as const;

export function readSpecialDisplay(type: SpecialType, option: DataRecord) {
  if (type === 'StationOverviewPanel') return { componentType: type, panel: option.panel };
  if (type === 'WaterSystemMonitor') return { componentType: type, streamUrl: option.streamUrl, bimModels: option.bimModels };
  if (type === 'StationDomainMonitor') return { componentType: type, domain: option.domain, bimModels: option.bimModels,
    cameraSourceCount: Array.isArray(option.cameraSources) ? option.cameraSources.length : 0 };
  if (type === 'StationDisposalCenter') return { componentType: type, view: option.view, bimModels: option.bimModels };
  if (type === 'StationEmergencyCenter') return { componentType: type, view: option.view, bimModels: option.bimModels, outdoorModels: option.outdoorModels };
  if (type === 'StationOperations') return { componentType: type, view: option.view };
  if (type === 'W3DEditor') return { componentType: type, showToolbar: option.showToolbar === true,
    subroutePageUids: option.subroutePageUids };
  if (type === 'EntityTree') {
    const source = record(option.dataset).source;
    return { componentType: type, heading: option.heading, compact: option.density === 'compact',
      dataMode: option.dataMode, nodeCount: Array.isArray(source) ? source.length : 0 };
  }
  const map = record(option.svgMap3D), style = record(map.sceneStyle), tags = record(map.tags);
  const border = Array.isArray(style.outBorderColor) ? style.outBorderColor[0] : undefined;
  const colors = Array.isArray(style.blockColor) ? style.blockColor : [];
  return { componentType: type, backgroundColor: style.backgroundColor, surfaceImagery: style.surfaceImagery, showBase: style.showBase,
    outlineColor: border, outlineWidth: style.outBorderWidth, borderColor: style.borderColor, topColor: colors[0], sideColor: colors[1],
    sideHeight: record(map.controls).sideHeight, cameraFov: record(map.setCameraParams).fov,
    showLabels: tags.showTags, labelSize: tags.fontSize, labelColor: tags.fontColor,
    drillDown: Object.entries(drillType).find(([, value]) => value === record(map.drillDown).type)?.[0] };
}

export function patchSpecialDisplay(option: DataRecord, settings: SpecialDisplaySettings) {
  if (settings.componentType === 'StationOverviewPanel') return { ...option, panel: settings.panel };
  if (settings.componentType === 'WaterSystemMonitor') {
    const { streamUrl, bimModels } = settings;
    return { ...option, ...(streamUrl === undefined ? {} : { streamUrl }), ...(bimModels === undefined ? {} : { bimModels }) };
  }
  if (settings.componentType === 'StationDomainMonitor') {
    const { domain, bimModels, cameraSources } = settings;
    return { ...option, ...(domain === undefined ? {} : { domain }), ...(bimModels === undefined ? {} : { bimModels }),
      ...(cameraSources === undefined ? {} : { cameraSources }) };
  }
  if (settings.componentType === 'StationDisposalCenter') {
    const { view, bimModels } = settings;
    return { ...option, ...(view === undefined ? {} : { view }), ...(bimModels === undefined ? {} : { bimModels }) };
  }
  if (settings.componentType === 'StationEmergencyCenter') {
    const { view, bimModels, outdoorModels } = settings;
    return { ...option, ...(view === undefined ? {} : { view }), ...(bimModels === undefined ? {} : { bimModels }),
      ...(outdoorModels === undefined ? {} : { outdoorModels }) };
  }
  if (settings.componentType === 'StationOperations') return { ...option, view: settings.view };
  if (settings.componentType === 'W3DEditor') {
    const { showToolbar, subroutePageUids } = settings;
    return { ...option, ...(showToolbar === undefined ? {} : { showToolbar }),
      ...(subroutePageUids === undefined ? {} : { subroutePageUids: [...new Set(subroutePageUids)] }) };
  }
  if (settings.componentType === 'EntityTree') {
    const { heading, compact, sampleNodes } = settings;
    return { ...option, ...(heading === undefined ? {} : { heading }),
      ...(compact === undefined ? {} : { density: compact ? 'compact' : 'standard' }),
      ...(sampleNodes === undefined ? {} : { dataMode: 'sample', dataset: { source: sampleNodes } }) };
  }
  const { backgroundColor, surfaceImagery, outlineColor, outlineWidth, borderColor, topColor, sideColor,
    sideHeight, cameraFov, showLabels, labelSize, labelColor, drillDown, showBase } = settings;
  const map = record(option.svgMap3D), style = record(map.sceneStyle), tags = record(map.tags);
  const colors = Array.isArray(style.blockColor) ? [...style.blockColor] : ['#257df9cc', '#145ca9'];
  if (topColor !== undefined) colors[0] = topColor;
  if (sideColor !== undefined) colors[1] = sideColor;
  const sceneStyle = { ...style, ...(topColor === undefined && sideColor === undefined ? {} : { blockColor: colors }),
    ...(backgroundColor === undefined ? {} : { backgroundColor }), ...(showBase === undefined ? {} : { showBase }),
    ...(surfaceImagery === undefined ? {} : { surfaceImagery }), ...(borderColor === undefined ? {} : { borderColor }),
    ...(outlineColor === undefined ? {} : { outBorderColor: [outlineColor] }),
    ...(outlineWidth === undefined ? {} : { outBorderWidth: outlineWidth }) };
  return {
    ...option,
    svgMap3D: { ...map, sceneStyle,
      ...(sideHeight === undefined ? {} : { controls: { ...record(map.controls), sideHeight } }),
      ...(cameraFov === undefined ? {} : { setCameraParams: { ...record(map.setCameraParams), fov: cameraFov } }),
      ...(drillDown === undefined ? {} : { drillDown: { ...record(map.drillDown), type: drillType[drillDown] } }),
      tags: { ...tags, ...(showLabels === undefined ? {} : { showTags: showLabels }),
        ...(labelSize === undefined ? {} : { fontSize: labelSize }), ...(labelColor === undefined ? {} : { fontColor: labelColor }) },
    },
  };
}
