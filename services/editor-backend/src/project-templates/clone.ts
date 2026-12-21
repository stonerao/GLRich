import { randomUUID } from 'node:crypto';

function isFixedSceneReference(value: any): boolean {
  return Boolean(
    value?.projectSource?.projectId &&
      ['draft', 'published', 'release'].includes(value.projectSource.kind) &&
      value.projectData,
  );
}

export function collectTemplateComponentIds(
  value: unknown,
  ids: Map<string, string>,
): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    // 外部场景快照须与所引用版本的 hash 一致，只重映射二维宿主及其引用。
    if (
      isFixedSceneReference(value) &&
      ['projectSource', 'projectData'].includes(key)
    )
      continue;
    if (
      ['componentList', 'components', 'groupList', 'childrenList'].includes(
        key,
      ) &&
      Array.isArray(child)
    ) {
      for (const component of child) {
        if (typeof component?.id === 'string' && !ids.has(component.id))
          ids.set(component.id, randomUUID());
      }
    }
    collectTemplateComponentIds(child, ids);
  }
}

export function remapTemplateReferences(
  value: unknown,
  ids: Map<string, string>,
): any {
  const keys = [...ids.keys()].sort(
    (left, right) => right.length - left.length,
  );
  const shortestKeyLength = keys[keys.length - 1]?.length ?? Infinity;
  const pattern = keys.length
    ? new RegExp(
        keys.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
        'g',
      )
    : null;
  const visit = (item: unknown): any => {
    if (typeof item === 'string') {
      const mapped = ids.get(item);
      if (mapped !== undefined) return mapped;
      return pattern && item.length >= shortestKeyLength
        ? item.replace(pattern, (key) => ids.get(key)!)
        : item;
    }
    if (Array.isArray(item)) return item.map(visit);
    if (item && typeof item === 'object')
      return Object.fromEntries(
        Object.entries(item).map(([key, child]) => [
          ids.get(key) || key,
          isFixedSceneReference(item) &&
          ['projectSource', 'projectData'].includes(key)
            ? structuredClone(child)
            : visit(child),
        ]),
      );
    return item;
  };
  return visit(value);
}

export function applyTemplateDataMode(
  content: any,
  mode: 'sample' | 'pending',
): any {
  content.templateDataMode = mode;
  const visit = (items: any[]) => {
    for (const component of items) {
      if (component.templateData) {
        component.option = component.templateData[mode];
        delete component.templateData;
        if (mode === 'pending') {
          if (!component.templateRole?.startsWith('camera-'))
            component.events = {};
          delete component.option.templateSnapshot;
        }
      }
      if (Array.isArray(component.groupList)) visit(component.groupList);
      if (Array.isArray(component.childrenList)) visit(component.childrenList);
    }
  };
  visit(content.componentList || []);
  return content;
}
