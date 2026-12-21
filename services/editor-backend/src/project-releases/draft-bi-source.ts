import { BadRequestException } from '@nestjs/common';

const draftBiSourceKey = '__w3dDraftBiSourceV1';
const escapedDraftBiSourceKey = new RegExp(
  '"' + [...draftBiSourceKey].map((character) =>
    `(?:${character}|\\\\u${character.charCodeAt(0).toString(16).padStart(4, '0')})`,
  ).join('') + '"\\s*:',
  'i',
);

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function withoutDraftBiSource(contentJson: string): string {
  if (!contentJson.trim()) return contentJson;
  if (!contentJson.includes(draftBiSourceKey) && !escapedDraftBiSourceKey.test(contentJson)) {
    return contentJson;
  }
  let document: unknown;
  try {
    document = JSON.parse(contentJson);
  } catch {
    throw new BadRequestException('页面内容无法解析，不能生成公开内容');
  }
  let changed = false;
  const visit = (items: unknown[]) => {
    for (const item of items) {
      const component = record(item);
      const query = record(record(component.option).biQuery);
      if (Object.hasOwn(query, draftBiSourceKey)) {
        delete query[draftBiSourceKey];
        changed = true;
      }
      if (Array.isArray(component.groupList)) visit(component.groupList);
      if (Array.isArray(component.childrenList)) visit(component.childrenList);
    }
  };
  const root = record(document);
  if (Array.isArray(root.componentList)) visit(root.componentList);
  if (Array.isArray(root.components)) visit(root.components);
  return changed ? JSON.stringify(document) : contentJson;
}

export function withoutDraftBiSourceConfig(
  config: Record<string, any>,
): Record<string, any> {
  if (!Array.isArray(config.pages)) return config;
  return {
    ...config,
    ...(Array.isArray(config.sharedComponents) ? {
      sharedComponents: config.sharedComponents.map((definition: Record<string, unknown>) => {
        const content = withoutDraftBiSource(JSON.stringify({ componentList: [definition.root] }));
        return { ...definition, root: JSON.parse(content).componentList[0] };
      }),
    } : {}),
    pages: config.pages.map((value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
      const page = record(value);
      return {
        ...page,
        ...(typeof page.contentJson === 'string'
          ? { contentJson: withoutDraftBiSource(page.contentJson) }
          : {}),
        ...(typeof page.publishedContentJson === 'string'
          ? { publishedContentJson: withoutDraftBiSource(page.publishedContentJson) }
          : {}),
      };
    }),
  };
}
