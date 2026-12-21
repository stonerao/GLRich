const path = require('node:path');
const { createRequire } = require('node:module');
const { reactAppRoot, workspaceRoot } = require('../../workspace/package-paths.cjs');

const defaults = {
  TextCommon: 'Informations/Texts/TextCommon',
  TextParagraph: 'Informations/Texts/TextParagraph',
  TextGradient: 'Informations/Texts/TextGradient',
  TextBarrage: 'Informations/Texts/TextBarrage',
  Clock: 'Decorates/Mores/Clock',
  TimeCommon: 'Decorates/Mores/TimeCommon',
  LineCommon: 'Charts/Lines/LineCommon',
  BarCommon: 'Charts/Bars/BarCommon',
  BarLine: 'Charts/Bars/BarLine',
  PieCommon: 'Charts/Pies/PieCommon',
  Dial: 'Charts/Mores/Dial',
  Process: 'Charts/Mores/Process',
  PieCircle: 'Charts/Pies/PieCircle',
  WaterPolo: 'Charts/Mores/WaterPolo',
  IndicatorCard: 'Informations/Mores/IndicatorCard',
  EntityTree: 'Basics/Monitor/EntityTree',
  TablesBasic: 'Tables/Tables/TablesBasic',
  PivotTable: 'Tables/Analysis/PivotTable',
  Sunburst: 'Charts/Analysis/Sunburst',
  ContributionTree: 'Charts/Analysis/ContributionTree',
  Histogram: 'Charts/Analysis/Histogram',
  BoxPlot: 'Charts/Analysis/BoxPlot',
  CalendarHeatmap: 'Charts/Analysis/CalendarHeatmap',
  Image: 'Informations/Mores/Image',
  Video: 'Informations/Mores/Video',
  FlvPlayer: 'Informations/Mores/FlvPlayer',
  ImageCarousel: 'Informations/Mores/ImageCarousel',
  InputsButton: 'Informations/Inputs/InputsButton',
  InputsInput: 'Informations/Inputs/InputsInput',
  InputsPagination: 'Informations/Inputs/InputsPagination',
  InputsTab: 'Informations/Inputs/InputsTab',
  InputsRadioGroup: 'Informations/Inputs/InputsRadioGroup',
  InputsSelect: 'Informations/Inputs/InputsSelect',
  W3DEditor: 'Webgl/Editors/W3DEditor',
};
const mediaDefaults = { Image: '', Video: '', ImageCarousel: [] };

function buildCliComponentDefaults(publicEntries) {
  const app = reactAppRoot();
  const { buildSync } = createRequire(path.join(app, 'package.json'))('esbuild');
  const screen = './src/editors/screen';
  const enabled = new Set(publicEntries.filter(({ metadata }) => !metadata.disabled).map(({ metadata }) => metadata.key));
  const entries = Object.entries(defaults).filter(([key]) => enabled.has(key));
  const imports = entries.map(([, file], index) => `import * as entry${index} from '${screen}/components/${file}/defaults.ts';`);
  const factories = entries.map(([key], index) => `${key}: createScreenComponent('${key}', '', entry${index})`);
  const source = [
    `import { createScreenComponent } from '${screen}/componentFactory.ts';`,
    ...imports,
    'export const components = {' + factories.join(', ') + '};',
  ].join('\n');
  const compiled = buildSync({
    stdin: { contents: source, resolveDir: app },
    alias: { '@w3d/screen-core': path.join(workspaceRoot, 'packages/screen-core/src/index.ts') },
    bundle: true, platform: 'node', format: 'cjs', write: false,
    loader: { '.png': 'empty', '.mp4': 'empty' },
  }).outputFiles[0].text;
  const result = { exports: {} };
  new Function('module', 'exports', compiled)(result, result.exports);
  return Object.fromEntries(Object.entries(result.exports.components).map(([key, { id, ...component }]) => {
    if (Object.hasOwn(mediaDefaults, key)) component.option.dataset = mediaDefaults[key];
    return [key, component];
  }));
}

module.exports = { buildCliComponentDefaults };
