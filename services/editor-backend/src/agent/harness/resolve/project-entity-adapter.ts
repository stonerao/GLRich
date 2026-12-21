import { inferSpaceFromName } from './units';
import { buildEntityGraph, type EntityGraph } from './entity-graph';

/**
 * 实体图适配器：把**真实项目数据**映射成 `EntityGraphDescriptor`。
 *
 * M2 交付了可独立验证的解析内核，但没写这层 —— 因为需要先看清真实数据的形状。
 * 现在核对结论是：
 *
 * - 场景组件：`{ id, name, type, visible, locked }`（2D 页面组件同构）
 * - 变量：`{ name, value }`
 * - 空间层级：**不存在**。所以空间信息只能由 `inferSpaceFromName` 从命名推断，
 *   且必然带 `inferred: true`。
 *
 * 这层的职责只有"搬运 + 标注来源"，不做任何猜测性补全：
 * 拿不到就是拿不到，让解析器去反问，而不是在这里编一个。
 */

/** 组件的真实形状（与 `createSceneContextReader` 采集的一致）。 */
export interface ProjectComponentSource {
  id: string;
  name?: string;
  type?: string;
  visible?: boolean;
  locked?: boolean;
  /** 若组件配置里已带权威空间信息，优先使用，并标记为非推断。 */
  space?: { building?: string; floor?: string; room?: string };
  aliases?: string[];
}

export interface ProjectEntitySource {
  projectId?: string;
  projectName?: string;
  /** 页面（2D 大屏）。pageUid 是稳定标识。 */
  pages?: Array<{ pageUid: string; name?: string; aliases?: string[] }>;
  components?: ProjectComponentSource[];
  variables?: Array<{ name: string; aliases?: string[] }>;
  buildingPoints?: Array<{ id: string; name?: string; aliases?: string[] }>;
}

export interface EntityGraphBuildReport {
  graph: EntityGraph;
  /** 统计信息，用于可观测性与排查（例如"为什么解析不到楼栋"）。 */
  stats: {
    components: number;
    variables: number;
    pages: number;
    buildingPoints: number;
    /** 组件中空间信息来自命名推断的数量。 */
    inferredSpaces: number;
    /** 组件中携带权威空间信息的数量。 */
    authoritativeSpaces: number;
  };
  /** 以命名推断为主的提示，供前端在 UI 上解释"为什么它不认识我的叫法"。 */
  warnings: string[];
}

export function buildProjectEntityGraph(source: ProjectEntitySource): EntityGraphBuildReport {
  let inferredSpaces = 0;
  let authoritativeSpaces = 0;

  const components = (source.components ?? []).map((component) => {
    // 权威空间优先；没有才退到命名推断，且推断结果必带 inferred 标记。
    let space = component.space
      ? { ...component.space, inferred: false }
      : inferSpaceFromName(component.name ?? '');

    if (component.space) authoritativeSpaces += 1;
    else if (space) inferredSpaces += 1;
    else space = undefined;

    return {
      id: component.id,
      name: component.name || component.id,
      type: component.type,
      visible: component.visible,
      locked: component.locked,
      aliases: component.aliases,
      space,
    };
  });

  // 页面与点位作为独立实体进入图：模型常需要"切到某个页面"或"定位到某个点位"。
  const pageEntities = (source.pages ?? []).map((page) => ({
    id: page.pageUid,
    name: page.name || page.pageUid,
    type: 'ProjectPage',
    aliases: page.aliases,
  }));

  const graph = buildEntityGraph({
    projectId: source.projectId,
    projectName: source.projectName,
    components: [...components, ...pageEntities],
    variables: source.variables ?? [],
    buildingPoints: source.buildingPoints ?? [],
  });

  const stats = {
    components: components.length,
    variables: source.variables?.length ?? 0,
    pages: pageEntities.length,
    buildingPoints: source.buildingPoints?.length ?? 0,
    inferredSpaces,
    authoritativeSpaces,
  };

  return { graph, stats, warnings: buildWarnings(stats) };
}

/**
 * 生成可操作的提示。
 *
 * 目的很具体：当用户说「A栋3层的空调」而项目里组件名叫「空调01」时，
 * 解析必然失败，而用户只会感到"它听不懂我"。这些提示让前端能解释原因
 * 并给出改法（改命名或指定空间），而不是留下一个无解的空结果。
 */
function buildWarnings(stats: EntityGraphBuildReport['stats']): string[] {
  const warnings: string[] = [];

  if (stats.components > 0 && stats.inferredSpaces === 0 && stats.authoritativeSpaces === 0) {
    warnings.push(
      '没有任何组件带有空间信息（既未配置，也无法从命名推断出楼栋/楼层）。' +
        '涉及「某栋某层」的指代会无法解析，建议在组件命名中包含楼栋与楼层，例如「A栋3层-空调-01」。',
    );
  }
  if (stats.inferredSpaces > 0 && stats.authoritativeSpaces === 0) {
    warnings.push(
      `有 ${stats.inferredSpaces} 个组件的空间信息来自命名推断，不是项目中的权威结构。` +
        '改名会导致指代结果变化。',
    );
  }
  if (stats.components > 30) {
    warnings.push(
      `组件数量为 ${stats.components}，建议依赖检索而非全量目录，避免上下文膨胀。`,
    );
  }
  return warnings;
}
