import { requestData } from '../../../../api/client';
import type { AgentDashboardDesignArtifact } from '@w3d/agent-react/artifacts/dashboard/design';
import { dashboardTransport } from '../dashboard/services';
import type { DataRecord } from '@w3d/screen-core';
import { normalizeNativeSceneDesign } from '@w3d/agent-react/artifacts/scene/api';

export { SCENE_DESIGN_INTENT } from '@w3d/agent-react/artifacts/scene/api';
export async function requestNativeSceneDesign(payload: DataRecord, signal: AbortSignal): Promise<AgentDashboardDesignArtifact> {
    const result = await requestData<DataRecord>('/agent/runs/scene-design', { method: 'post', data: payload, signal });
    return normalizeNativeSceneDesign(result);
}
export const sceneDesignTransport = { request: requestNativeSceneDesign, blueprint: dashboardTransport.blueprint };
