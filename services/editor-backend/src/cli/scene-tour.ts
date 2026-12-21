import { cliSceneTourOptionsSchema, type CliSceneTourOptions, type CliSceneTourRoute } from '@w3d/contracts/schemas';
import { w3dComponentDefaults } from '../ai/w3d/catalog';
import { cliError } from './protocol';
import { materializeSceneTourViews, readSceneCameras, type SceneCameraAliases } from './scene-camera';

type DataRecord = Record<string, unknown>;
const record = (value: unknown): DataRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const optionKeys = Object.keys(cliSceneTourOptionsSchema.shape);
const viewKeys = ['id', 'name', 'cameraType', 'position', 'target', 'lookAt', 'fov', 'zoom', 'orthographicSize',
  'controlsTarget', 'orbitTarget', 'near', 'far', 'perspectiveParams', 'orthographicParams'];

function effective(settings: DataRecord, defaults: DataRecord, key: string) {
  return settings[key] === undefined ? defaults[key] : settings[key];
}

export function sceneTourSummary(config: DataRecord) {
  const defaults = record(w3dComponentDefaults('CameraTour'));
  const views = Array.isArray(config.views) ? config.views.map(view => {
    const point = record(view);
    return Object.fromEntries(viewKeys.filter(key => Object.hasOwn(point, key)).map(key => [key, point[key]]));
  }) : [];
  return {
    viewSource: effective(config, defaults, 'viewSource'),
    views,
    ...Object.fromEntries(optionKeys.map(key => [key, effective(config, defaults, key)])),
  };
}

export function planSceneTour(
  document: DataRecord, current: DataRecord, route: CliSceneTourRoute | undefined, options: CliSceneTourOptions, aliases: SceneCameraAliases,
) {
  const defaults = record(w3dComponentDefaults('CameraTour'));
  const config = { ...current };
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && value !== effective(config, defaults, key)) config[key] = value;
  }
  if (route?.source === 'scene') {
    config.viewSource = 'sceneUserData';
    config.views = [];
  } else if (route?.source === 'views') {
    config.viewSource = 'config';
    config.views = materializeSceneTourViews(document, route.views, aliases);
  }
  const validateRoute = route !== undefined || options.enabled === true || options.autoStart === true;
  if ((validateRoute || options.loop !== undefined || options.duration !== undefined) &&
      Number(effective(config, defaults, 'loop')) === 0 && Number(effective(config, defaults, 'duration')) === 0) {
    throw cliError(422, 'SCENE_TOUR_TIMING_INVALID', '无限循环的定点漫游需要大于零的段时长');
  }
  return { config, validateRoute };
}

export function assertSceneTourRoute(document: DataRecord, config: DataRecord) {
  const defaults = record(w3dComponentDefaults('CameraTour'));
  const stored = Array.isArray(config.views) ? config.views : [];
  const { cameraViews } = record(document.ui);
  const source = Array.isArray(cameraViews) ? cameraViews : Array.isArray(document.cameraViews) ? document.cameraViews : [];
  const followsScene = source.length > 0 && effective(config, defaults, 'viewSource') === 'sceneUserData';
  const points = followsScene ? source : stored;
  if (points.length < 2 || points.some(point => point !== record(point)) ||
      followsScene && readSceneCameras(document).views.some(view => !view.camera)) {
    throw cliError(422, 'SCENE_TOUR_ROUTE_INVALID', '定点漫游需要至少两个有效视角', { viewCount: points.length });
  }
}
