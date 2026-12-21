import { normalizeDashboardDesign, type AgentDashboardDesignArtifact } from '../dashboard/design';
import type { DataRecord } from '@w3d/screen-core';

export const SCENE_DESIGN_INTENT = /^(?:(?:请|帮我|给我)\s*)*(?:生成|创建|搭建|添加|补充|配置|设置|调整|替换|迁移|修改)[^。！？\n]*(?:场景蓝图|场景功能|巡游|漫游|摄像头点位|告警点位|电解槽|车辆定位|氧化铝场景|电解铝场景|铝矿场景)/;
export function normalizeNativeSceneDesign(result: DataRecord): AgentDashboardDesignArtifact {
    const design = normalizeDashboardDesign({ schemaVersion: 'glrich.dashboard-design/v1', applyMode: 'review_only', design: result });
    if (design.brief.intent !== 'scene' || design.target.pageUid !== 'native-scene') throw new Error('场景设计目标无效');
    return design;
}
