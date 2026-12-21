export {
  applyVerticalOffset,
  inferSpaceFromName,
  isValidLongitudeLatitude,
  normalizeChineseNumber,
  normalizeComparableText,
  parseLength,
  toMeters,
  verticalComponentIndex,
} from './units';
export type { CoordinateSystem, LengthUnit, UpAxis } from './units';

export { buildEntityGraph, findByNameCandidates, indexEntities, matchesSpace } from './entity-graph';
export type { EntityGraph, EntityGraphDescriptor } from './entity-graph';

export { resolveReference } from './reference-resolver';
export type { ResolveOptions } from './reference-resolver';
