export {
  STABLE_BLOCK_ORDER,
  VOLATILE_BLOCK_ORDER,
  assembleContext,
  buildCatalogBlock,
  computePrefixHash,
  diffPrefix,
} from './blocks';
export type { AssembledContext, CacheClass, ContextBlock, PrefixDrift } from './blocks';

export { DEFAULT_FRAME_OPTIONS, FrameManager } from './frames';
export type { FrameDetail, FrameManagerOptions, FrameRef, FrameRequest } from './frames';

export {
  DEFAULT_COMPACTION_OPTIONS,
  assertToolPairing,
  compactHistory,
  findRoundBoundaries,
} from './compaction';
export type { CompactionOptions, CompactionResult } from './compaction';
