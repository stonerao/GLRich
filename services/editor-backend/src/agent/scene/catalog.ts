import { BadRequestException, ConflictException } from '@nestjs/common';
import { availableSceneFeatures } from '@w3d/contracts';
import catalog from './blueprints.json';

export interface SceneBlueprint {
  key: string;
  name: string;
  source: { contentHash: string; coordinateSystem: string };
  options: Record<string, unknown>;
}

export const sceneBlueprints: SceneBlueprint[] = catalog.blueprints;
export function getSceneBlueprint(key: string, sourceHash?: string) {
  const blueprint = sceneBlueprints.find(item => item.key === key);
  if (!blueprint) throw new BadRequestException('未找到已验证的三维场景蓝图');
  if (sourceHash && sourceHash !== blueprint.source.contentHash)
    throw new ConflictException('场景蓝图版本已变化，请重新生成方案');
  return blueprint;
}
export function sceneBlueprintCatalog() {
  return sceneBlueprints.map(blueprint => ({
    key: blueprint.key, name: blueprint.name, sourceHash: blueprint.source.contentHash,
    coordinateSystem: blueprint.source.coordinateSystem,
    features: availableSceneFeatures(blueprint),
  }));
}
