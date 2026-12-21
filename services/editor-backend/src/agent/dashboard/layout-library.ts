import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getW3DRuntimePaths } from '../../config/runtime-paths';
import type { BuiltinCatalog } from '../../project-templates/builtin/types';
import {
  applyTemplateDataMode,
  collectTemplateComponentIds,
  remapTemplateReferences,
} from '../../project-templates/clone';

export type LayoutFamily = 'ocean' | 'central' | 'minimal';
export interface LayoutRegion {
  name: string;
  kind: string;
  rect: { x: number; y: number; w: number; h: number };
  children: LayoutRegion[];
}
export interface LayoutReference {
  family: LayoutFamily;
  key: string;
  name: string;
  version: number;
  contentHash: string;
  catalogVersion: string;
  componentCount: number;
}
export interface LearnedLayout extends Omit<LayoutReference, 'catalogVersion'> {
  scene?: { blueprint: string; sourceHash: string; features: string[]; componentTypes: string[] };
  familyName: string;
  category: string;
  prototype: string;
  canvas: { width: number; height: number };
  background: string;
  aliases: string[];
  style: { name: string; preset: LayoutFamily };
  regions: LayoutRegion[];
  slots: Array<{ name: string; unit: string; parent: string }>;
  canInstantiate: boolean;
  canCompose: boolean;
  split: 'reference' | 'evaluation';
}

const builtinRoot = join(__dirname, '../../project-templates/builtin');
let library: { version: string; pages: LearnedLayout[] } | undefined;
const sources = new Map<LayoutFamily, BuiltinCatalog>();
export function getLayoutLibrary() {
  library ??= JSON.parse(
    readFileSync(join(builtinRoot, 'layouts/catalog.json'), 'utf8'),
  );
  return library!;
}
const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[\s·/\-_]/g, '');
const familyPatterns: Record<LayoutFamily, RegExp> = {
  ocean: /深海|ocean/i,
  central: /中控|central/i,
  minimal: /极简|minimal/i,
};
export const LAYOUT_FAMILY_PATTERN =
  /深海|ocean|中控|central|极简|minimal/i;

export function toLayoutReference(page: LearnedLayout): LayoutReference {
  return {
    family: page.family,
    key: page.key,
    name: page.name,
    version: page.version,
    contentHash: page.contentHash,
    catalogVersion: getLayoutLibrary().version,
    componentCount: page.componentCount,
  };
}

export function retrieveLayouts(text: string, limit = 4): LearnedLayout[] {
  const family = (Object.keys(familyPatterns) as LayoutFamily[]).find((key) =>
    familyPatterns[key].test(text),
  );
  const q = normalize(text);
  const productionBI =
    /(?:生产|经营|工艺)[^，。；]{0,12}(?:BI|报表)|(?:BI|报表)[^，。；]{0,12}(?:生产|经营|工艺)/i.test(
      text,
    );
  const kind = /三维|3D|数字孪生/i.test(text)
    ? 'digital-twin'
    : productionBI
      ? 'production-bi'
      : /设备|监控|告警/.test(text)
        ? 'equipment'
        : /超宽|宽屏|中控.*大屏/.test(text)
          ? 'wide-dashboard'
          : 'production-bi';
  const grams = [
    ...new Set(
      q
        .match(/[\u4e00-\u9fa5]{2,}/g)
        ?.flatMap((term) =>
          Array.from({ length: term.length - 1 }, (_, index) =>
            term.slice(index, index + 2),
          ),
        ) || [],
    ),
  ];
  return getLayoutLibrary()
    .pages.filter(
      (page) =>
        (!family || page.family === family) &&
        page.canCompose &&
        page.split === 'reference',
    )
    .map((page) => ({
      page,
      score:
        (page.category === kind ? 10 : 0) +
        grams.filter((gram) =>
          normalize(
            `${page.name}${page.regions.map((region) => region.name).join('')}`,
          ).includes(gram),
        ).length,
    }))
    .sort((a, b) => b.score - a.score || a.page.key.localeCompare(b.page.key))
    .slice(0, limit)
    .map((item) => item.page);
}

export function resolveLayoutRequest(text: string) {
  if (!getLayoutLibrary().pages.length || !LAYOUT_FAMILY_PATTERN.test(text)) return null;
  const family = (Object.keys(familyPatterns) as LayoutFamily[]).find((key) =>
    familyPatterns[key].test(text),
  )!;
  const q = normalize(text);
  const matches = getLayoutLibrary()
    .pages.filter((page) => page.family === family)
    .map((page) => ({
      page,
      length: Math.max(
        0,
        ...page.aliases
          .map((alias) => normalize(alias))
          .filter((alias) => alias.length >= 3 && q.includes(alias))
          .map((alias) => alias.length),
      ),
    }))
    .filter((item) => item.length > 0)
    .sort((a, b) => b.length - a.length);
  const best = matches.filter((item) => item.length === matches[0]?.length);
  if (best.length > 1)
    throw new BadRequestException(
      `模板名称不唯一，请指定：${best.map((item) => `${item.page.familyName}/${item.page.name}`).join('、')}`,
    );
  const compose = /风格|同类|组合|参考|类似|仿照|新业务/.test(text);
  if (
    compose &&
    /拓扑|GIS|视频|摄像|用户管理|权限管理|后台管理|表单|车辆定位/i.test(text)
  )
    throw new BadRequestException(
      '该类型目前支持指定原版模板生成，独立区块组合尚未开放。请明确原版页面名称。',
    );
  if (best.length === 1)
    return {
      mode: compose ? ('compose' as const) : ('template' as const),
      page: best[0].page,
    };
  if (/模板|原版|原样|复刻/.test(text) && !compose) {
    const candidates = retrieveLayouts(text);
    throw new BadRequestException(
      `请指定要使用的${candidates[0]?.familyName || family}页面：${candidates.map((page) => page.name).join('、')}`,
    );
  }
  const page = retrieveLayouts(text, 1)[0];
  return page ? { mode: 'compose' as const, page } : null;
}

export function layoutPrompt(pages: LearnedLayout[], userId?: string): string {
  return (
    `受信布局样例（只参考语义与区域层级，不能输出 ID/坐标/数值/URL）：\n${JSON.stringify(
      pages.map((page) => ({
        reference: `${page.familyName}/${page.name}`,
        category: page.category,
        style: page.style.name,
        regions: page.regions.map((region) => ({
          title: region.name,
          sections: region.children.map((child) => child.name),
        })),
        metrics: [...new Set(page.slots.map((slot) => slot.name))].slice(0, 16),
        scene: page.scene,
      })),
    )}` + approvedLayoutPrompt(pages, userId)
  );
}

export function instantiateLayout(
  reference: LayoutReference,
  mode: 'sample' | 'pending',
) {
  const page = getLayoutLibrary().pages.find(
    (item) => item.family === reference.family && item.key === reference.key,
  );
  if (!page) throw new BadRequestException('布局引用不存在');
  if (
    page.version !== Number(reference.version) ||
    page.contentHash !== reference.contentHash ||
    getLayoutLibrary().version !== reference.catalogVersion
  )
    throw new ConflictException('布局版本已变化，请重新生成草稿');
  let catalog = sources.get(page.family);
  if (!catalog) {
    catalog = JSON.parse(
      readFileSync(join(builtinRoot, page.family, 'catalog.json'), 'utf8'),
    ) as BuiltinCatalog;
    sources.set(page.family, catalog);
  }
  const original = Object.values(catalog.pageSets || {})
    .flat()
    .find(
      (item) =>
        (item.content.componentList as any[])?.find(component => /Screen$/.test(component.key))?.option?.pageKey ===
        page.key,
    );
  if (
    !original ||
    createHash('sha256')
      .update(JSON.stringify(original.content))
      .digest('hex') !== page.contentHash
  )
    throw new ConflictException('布局来源与索引不一致，请重新构建布局知识库');
  const ids = new Map<string, string>();
  collectTemplateComponentIds(original.content, ids);
  const content = applyTemplateDataMode(
    remapTemplateReferences(original.content, ids),
    mode,
  );
  const screen = content.componentList.find((item: any) =>
    /Screen$/.test(item.key),
  );
  // 单页实例化不保留指向源工程其它页的导航，避免跳入并未复制的页面。
  screen.option.navigation = {};
  screen.option.lockPage = true;
  screen.option.dataMode = mode;
  content.layoutLearning = {
    reference: toLayoutReference(page),
    mode: 'template',
  };
  return {
    reference: toLayoutReference(page),
    content,
    canvas: page.canvas,
    background: page.background,
  };
}

export interface LayoutFeedbackInput {
  projectId: string;
  pageUid: string;
  revision: number;
  verdict: 'approved';
}
function feedbackPath() {
  return join(
    getW3DRuntimePaths().runtimeRoot,
    'layout-learning',
    'approved.json',
  );
}
function readFeedback(): Array<Record<string, any>> {
  const file = feedbackPath();
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
}
export function recordLayoutFeedback(
  userId: string,
  content: any,
  input: LayoutFeedbackInput,
) {
  const provenance = content.editCanvasConfig?.layoutLearning;
  if (!provenance || input.verdict !== 'approved')
    throw new BadRequestException('页面没有可审核的生成来源');
  const page = getLayoutLibrary().pages.find(
    (item) =>
      item.family === provenance.reference?.family &&
      item.key === provenance.reference?.key,
  );
  if (
    !page ||
    provenance.reference.catalogVersion !== getLayoutLibrary().version ||
    provenance.reference.contentHash !== page.contentHash ||
    provenance.reference.version !== page.version
  )
    throw new ConflictException('布局来源已更新，请重新生成并检查效果');
  const items = readFeedback();
  const walk = (nodes: any[]): any[] =>
    nodes.flatMap((node) => [node, ...walk(node.childrenList || [])]);
  const nodes = walk(content.componentList || []);
  const sample = {
    userId,
    projectId: input.projectId,
    pageUid: input.pageUid,
    revision: input.revision,
    approvedAt: new Date().toISOString(),
    catalogVersion: getLayoutLibrary().version,
    reference: provenance.reference,
    generationMode: provenance.generationMode,
    modules: (provenance.modules?.length
      ? provenance.modules
      : nodes
          .filter((node) => node.option?.kind === 'module')
          .map((node) => ({
            kind: 'source-section',
            title: node.option.moduleName,
            node,
          }))
    ).map((module: any) => {
      const panel =
        module.node ||
        nodes.find((node) => node.agentSemanticRef === `${module.id}:panel`);
      return {
        kind: module.kind,
        title: String(panel?.option.title || module.title).slice(0, 120),
        metrics: walk(panel?.childrenList || [])
          .filter(
            (node) =>
              node.key === 'ScreenMetricValue' ||
              node.option?.kind === 'metric',
          )
          .map((node) => ({
            name: String(
              node.option.title ||
                node.option.text ||
                node.option.moduleName ||
                '',
            ).slice(0, 120),
            unit: String(
              node.option.unit || node.option.originalUnit || '',
            ).slice(0, 40),
          })),
      };
    }),
    canvas: {
      width: content.editCanvasConfig.width,
      height: content.editCanvasConfig.height,
    },
    verdict: 'approved',
    draftHash: provenance.draftHash,
  };
  const previous = items.findIndex(
    (item) => item.draftHash === sample.draftHash && item.userId === userId,
  );
  if (previous >= 0) items.splice(previous, 1);
  items.push(sample);
  const file = feedbackPath();
  mkdirSync(join(getW3DRuntimePaths().runtimeRoot, 'layout-learning'), {
    recursive: true,
  });
  writeFileSync(
    file,
    `${JSON.stringify(items.slice(-200), null, 2)}\n`,
    'utf8',
  );
  return { accepted: true, sampleCount: Math.min(items.length, 200) };
}
function approvedLayoutPrompt(pages: LearnedLayout[], userId?: string) {
  if (!userId) return '';
  const samples = readFeedback()
    .filter(
      (item) =>
        item.userId === userId &&
        item.catalogVersion === getLayoutLibrary().version &&
        pages.some(
          (page) =>
            page.family === item.reference?.family &&
            page.key === item.reference?.key &&
            page.split === 'reference',
        ),
    )
    .slice(-3);
  return samples.length
    ? `\n用户已审核的语义组合（仅作参考）：${JSON.stringify(samples.map((item) => ({ reference: item.reference.name, modules: item.modules })))}`
    : '';
}
