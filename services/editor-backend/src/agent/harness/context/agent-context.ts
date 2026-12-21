import { filterAgentComponentCapability } from '@w3d/contracts';
import type { SceneContextDto } from '../../../ai/dto/chat.dto';

type Entry = Record<string, unknown>;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** 只召回明确目标的详情，始终保留全量实体身份与添加限制；歧义不替用户做选择。 */
export function selectAgentContext(
  context: SceneContextDto,
  input: string,
): Record<string, unknown> {
  const source = context as unknown as Record<string, unknown>;
  const components = (source.components ||
    source.componentList ||
    []) as Entry[];
  const query = input.toLocaleLowerCase();
  const bulk = /所有|全部|整页|全场景|全局|每个|各个|\ball\b|\bevery\b/i.test(
    input,
  );
  const selected = new Set([
    ...(context.selectedComponentIds ?? []),
    ...(context.selectedComponentId ? [context.selectedComponentId] : []),
  ]);
  const targets = new Set(
    components
      .filter(
        (component) =>
          selected.has(text(component.id)) ||
          ['id', 'name', 'type'].some((key) => {
            const value = text(component[key]).toLocaleLowerCase();
            return value && query.includes(value);
          }),
      )
      .map((component) => component.id),
  );
  const narrow = !bulk && targets.size > 0;
  let omittedConfigs = 0;
  const projectComponent = (component: Entry) => {
    if (!narrow || targets.has(component.id)) return component;
    const summary = { ...component };
    for (const field of ['config', 'events', 'dataBinding', 'variableBindings'])
      delete summary[field];
    if ('config' in component) omittedConfigs++;
    return summary;
  };
  const result = { ...source };
  if (Array.isArray(source.components))
    result.components = source.components.map(projectComponent);
  if (Array.isArray(source.componentList))
    result.componentList = source.componentList.map(projectComponent);
  if (Array.isArray(source.componentCatalog)) {
    const selectedTypes = new Set(
      components
        .filter((component) => targets.has(component.id))
        .map((component) => component.type),
    );
    result.componentCatalog = filterAgentComponentCapability(source.componentCatalog).map((entry: Entry) => {
      if (selectedTypes.has(entry.type)) return entry;
      const summary = { ...entry };
      for (const field of ['configSchema', 'defaultConfig'])
        delete summary[field];
      for (const field of [
        'configFields',
        'methods',
        'events',
        'bindableProperties',
        'dataBindingTemplates',
      ]) {
        if (!Array.isArray(entry[field])) continue;
        summary[field] = entry[field].map((item: Entry) =>
          Object.fromEntries(
            [
              'key',
              'type',
              'label',
              'required',
              'name',
              'title',
              'id',
              'value',
              'source',
              'triggerModes',
            ]
              .filter((key) => key in item)
              .map((key) => [key, item[key]]),
          ),
        );
      }
      return summary;
    });
  }
  result.contextSelection = {
    mode: narrow ? 'targeted' : 'full',
    retainedConfigIds: narrow ? [...targets] : undefined,
    omittedConfigEntries: omittedConfigs,
    note: '全部实体身份及能力限制仍在；缺席的配置不得猜测。需要其它配置时请明确目标或分批处理，能力详情使用 get_component_capability 读取。',
  };
  return result;
}
