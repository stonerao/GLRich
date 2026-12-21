import {
  componentCapabilitySchema,
  componentDashboardKinds,
  type ComponentCapability,
} from '@w3d/contracts/schemas';
import generated from './components.generated.json';

export interface ComponentCatalogEntry {
  metadata: {
    key: string;
    title: string;
    aliases?: string[];
    disabled?: boolean;
    chartKey: string;
    conKey: string;
    package: string;
    category: string;
    [key: string]: unknown;
  };
  implementation: string;
  visibility: 'public' | 'internal' | 'deprecated';
  capability?: ComponentCapability;
}

export const componentCatalog = {
  ...generated,
  entries: (generated.entries as ComponentCatalogEntry[]).map((entry) => ({
    ...entry,
    capability: entry.capability
      ? componentCapabilitySchema.parse(entry.capability)
      : undefined,
  })),
};
export const publicComponentEntries = componentCatalog.entries.filter(
  (entry) => entry.visibility === 'public',
);

export function builtinComponentConfig() {
  return {
    catalogRevision: componentCatalog.revision,
    categories: componentCatalog.categories.map((category) => ({ ...category })),
    components: publicComponentEntries.map((entry, index) => ({
      keyName: entry.metadata.key,
      parentKey: entry.metadata.package,
      displayName: entry.metadata.title,
      sortOrder: index + 1,
    })),
  };
}

export function dashboardComponentCapabilities() {
  return componentDashboardKinds.map((kind) => {
    const matches = publicComponentEntries.filter(
      (entry) => entry.capability?.dashboard?.kind === kind,
    );
    if (matches.length !== 1) {
      throw new Error(`驾驶舱能力 ${kind} 必须有且仅有一个组件实现`);
    }
    return {
      componentType: matches[0].metadata.key,
      ...matches[0].capability!.dashboard!,
    };
  });
}

export function componentSummary(entry: ComponentCatalogEntry) {
  return {
    key: entry.metadata.key,
    title: entry.metadata.title,
    category: entry.metadata.package,
    purpose: entry.capability?.purpose,
    support: entry.capability?.dashboard
      ? 'dashboard-compiled'
      : entry.capability ? 'described' : 'catalog-only',
  };
}

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const genericWords = new Set(['一个', '一个个', '这个', '当前', '需要', '组件', '添加', '显示', '展示', '支持', '使用', '数据', '修改', '设置', '提供', '哪里', '什么', '每个', '可以', '帮我']);

export function searchComponents(query: string) {
  const text = query.trim().toLowerCase();
  if (!text) return publicComponentEntries;
  const words = [...new Set(Array.from(segmenter.segment(text), part => part.segment)
    .filter(word => word.length >= 2 && !genericWords.has(word)))];
  return publicComponentEntries.map((entry) => {
    const names = [entry.metadata.key, entry.metadata.title].map(name => name.toLowerCase());
    const aliases = entry.metadata.aliases?.map(alias => alias.toLowerCase()) ?? [];
    const keywords = entry.capability?.keywords.map(keyword => keyword.toLowerCase()) ?? [];
    const description = [entry.capability?.purpose, entry.capability?.data.description].join(' ').toLowerCase();
    const score = (names.includes(text) ? 1000 : names.some(name => text.includes(name)) ? 200 : 0)
      + (aliases.some(alias => text.includes(alias)) ? 80 : 0)
      + keywords.filter(keyword => text.includes(keyword)).length * 6
      + Math.min(5, words.filter(word => description.includes(word)).length)
      + (names.some(name => name.includes(text)) || keywords.some(keyword => keyword.includes(text)) ? 1 : 0);
    return { entry, score };
  }).filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ entry }) => entry);
}

type CatalogContext = {
  components?: Array<{ id: string; name: string; type: string }>;
  selectedComponentIds?: string[];
  referencedComponentId?: string;
};

export function lookupComponentKnowledge(
  query: string,
  context?: CatalogContext,
) {
  const components = context?.components ?? [];
  const selected = new Set(context?.selectedComponentIds ?? []);
  const normalized = query.toLocaleLowerCase();
  const named = components.filter(
    (component) =>
      component.name.trim() &&
      normalized.includes(component.name.trim().toLocaleLowerCase()),
  );
  const bulk = /所有|全部|整页|全场景|全局|每个|各个|\ball\b|\bevery\b/i.test(query);
  const addition = !context?.referencedComponentId && /添加|新增|新建|创建|加(?:上|一个)|(?:做|画|想要|需要)一?[个张]|插入|\badd\b/iu.test(query);
  const usesExisting = !addition || /修改|调整|移动|替换|删除|改为|改成|选中|引用|同款|一样|相同|复制/u.test(query);
  const targets = context?.referencedComponentId
    ? components.filter(component => component.id === context.referencedComponentId) : !usesExisting ? [] : [
    ...named,
    ...components.filter((component) => selected.has(component.id)),
    ...(bulk ? components : []),
  ];
  const byKey = new Map(publicComponentEntries.map((entry) => [entry.metadata.key, entry]));
  const targetedEntries = [
    ...new Map(
      targets.flatMap((component) => {
        const entry = byKey.get(component.type);
        return entry ? [[entry.metadata.key, entry] as const] : [];
      }),
    ).values(),
  ];
  const matches = query.trim() ? searchComponents(query).filter(entry => !entry.metadata.disabled) : [];
  const ordered = addition ? [...matches.slice(0, 1), ...targetedEntries, ...matches] : [...targetedEntries, ...matches];
  const entries = [...new Set(ordered)].slice(0, 8);
  return {
    revision: componentCatalog.revision, entries, matches, addition,
    targetTypesTruncated: targetedEntries.some(entry => !entries.includes(entry)),
  };
}

export type ComponentKnowledge = ReturnType<typeof lookupComponentKnowledge>;

/** 每次只下发相关组件的说明；完整目录通过只读接口按需获取。 */
export function componentCatalogPrompt(query: string, context?: CatalogContext, knowledge = lookupComponentKnowledge(query, context)): string {
  return [
    'TRUSTED_2D_COMPONENT_CATALOG_JSON',
    JSON.stringify({
      revision: knowledge.revision,
      ...(knowledge.targetTypesTruncated ? { targetTypesTruncated: true } : {}),
      candidates: knowledge.entries.map((entry) => ({
        ...componentSummary(entry),
        capability: entry.capability,
        visualChannels: entry.metadata.visualChannels,
        eventTriggers: entry.metadata.eventTriggers,
        exposedProperties: entry.metadata.exposedProperties,
      })),
    }),
    'catalog-only 仅表示组件可被发现；described 仅表示字段已描述，不代表有完整页面编译器或已验证业务交互。dashboard-compiled 只对应声明的驾驶舱语义模块。',
    '组件名称、用途、属性与支持范围从目录读取。新增时只用候选中的可用类型，用户只要求添加时使用组件默认配置。只有用户明确要求绑定且数据来源或字段仍不确定时才询问绑定信息。用途确有歧义时提供与候选用途对应的选项，并允许用户补充。不得要求用户提供库内名称、类型键或配置路径。',
    '目录不是写入授权。模型只选择语义和已声明能力，ID、坐标、尺寸、业务数值、数据绑定和资源地址由确定性编译器或可信资源解析器提供。targetTypesTruncated 为 true 表示当前目标类型的能力未完整提供，应分批处理或请用户明确目标；缺少适配器、数据或资源时如实报告，不能宣称已接入。',
  ].join('\n');
}
