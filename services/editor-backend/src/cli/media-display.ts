import {
  cliFlvDisplaySchema, cliImageAnimationSchema, cliImageCarouselDisplaySchema, cliImageDisplaySchema, cliVideoDisplaySchema, type CliPageDisplayOperation,
} from '@w3d/contracts/schemas';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { optionRecord as record, optionScalar as scalar, readOptionFields as readFields } from './display-fields';

type DataRecord = Record<string, unknown>;
export const mediaDisplaySchemas = {
  Image: cliImageDisplaySchema, ImageCarousel: cliImageCarouselDisplaySchema, Video: cliVideoDisplaySchema, FlvPlayer: cliFlvDisplaySchema,
};
type MediaDisplayType = keyof typeof mediaDisplaySchemas;
type DisplaySettings = CliPageDisplayOperation['settings'];
export type MediaDisplaySettings = Extract<DisplaySettings, { componentType: MediaDisplayType }>;
const motionKinds = ['blink', 'bounce', 'rotate'] as const;
const motionDefaults = defaults.Image.option.animation;
const videoPlaybackDefaults = { autoReconnect: true, reconnectInterval: 3000, reconnectMaxCount: 3, connectTimeout: 15000 };

export function isMediaDisplayType(type: string): type is MediaDisplayType {
  return Object.hasOwn(mediaDisplaySchemas, type);
}

export function isMediaDisplay(settings: DisplaySettings): settings is MediaDisplaySettings {
  return isMediaDisplayType(settings.componentType);
}

export function readMediaDisplay(type: MediaDisplayType, source: DataRecord) {
  const option: DataRecord = { ...(type === 'Video' || type === 'FlvPlayer' ? videoPlaybackDefaults : {}), ...defaults[type].option, ...source };
  const { componentType: _type, ...fields } = mediaDisplaySchemas[type].shape;
  const settings = readFields(fields, option);
  if (type === 'Image') {
    const animation = record(option.animation);
    settings.animation = {
      type: scalar(animation.type) || motionDefaults.type,
      ...Object.fromEntries(motionKinds.map(kind => [
        kind, readFields(cliImageAnimationSchema.shape[kind].unwrap().shape, { ...motionDefaults[kind], ...record(animation[kind]) }),
      ])),
    };
  } else if (type === 'ImageCarousel') {
    settings.slidesPerView = scalar(option.slidesPerview);
  }
  return { ...settings, componentType: type };
}

export function patchMediaDisplay(option: DataRecord, settings: MediaDisplaySettings) {
  if (settings.componentType === 'Image') {
    const { componentType: _type, animation, ...fields } = settings;
    const next: DataRecord = { ...option, ...fields };
    if (animation) {
      const { type, ...parameters } = animation;
      const current = record(option.animation);
      const patch: DataRecord = { ...current, ...(type === undefined ? {} : { type }) };
      for (const kind of motionKinds) {
        if (parameters[kind]) patch[kind] = { ...record(current[kind]), ...parameters[kind] };
      }
      next.animation = patch;
    }
    return next;
  }
  if (settings.componentType === 'ImageCarousel') {
    const { componentType: _type, slidesPerView, ...fields } = settings;
    return { ...option, ...fields, ...(slidesPerView === undefined ? {} : { slidesPerview: slidesPerView }) };
  }
  const { componentType: _type, ...fields } = settings;
  return { ...option, ...fields };
}
