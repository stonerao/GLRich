import { sceneControlByCommand } from '@w3d/contracts';
import { findComponentById, record, walkComponents, type ScreenSession, type ScreenSnapshot } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import type { useEmbeddedScenes } from './scope';

function selectedSceneMatches(snapshot: ScreenSnapshot, componentId: string) {
    const scenes = [...walkComponents(snapshot.document.componentList)].filter(component => (component.key || component.chartConfig?.key) === 'W3DEditor');
    const selected = scenes.filter(component => snapshot.selection.includes(component.id));
    const candidates = selected.length ? selected : scenes;
    return candidates.length === 1 && candidates[0].id === componentId;
}

export async function executeAgentSceneControl({ session, scenes, actor, isCurrent }: {
    session: ScreenSession; scenes: ReturnType<typeof useEmbeddedScenes>; actor: string; isCurrent: () => boolean;
}, componentId: string, command: string, signal: AbortSignal) {
    signal.throwIfAborted();
    const snapshot = session.getSnapshot(), control = sceneControlByCommand(command), component = findComponentById(snapshot.document, componentId);
    if (!control || !component || (component.key || component.chartConfig?.key) !== 'W3DEditor') throw Error('场景或运行命令已失效');
    if (!selectedSceneMatches(snapshot, componentId)) throw Error('场景选择已变化，请重新生成计划');
    const project = record(component.option.projectData), recipe = record(project.sceneRecipe), namespace = recipe.namespace;
    if (typeof namespace !== 'string' || !namespace) throw Error('场景没有可识别的功能来源');
    const features = (Array.isArray(project.components) ? project.components : []).map(record).filter(item => {
        const owner = record(item.recipeOwner);
        return owner.namespace === namespace && owner.feature === control.feature;
    });
    if (features.length !== 1 || typeof features[0].id !== 'string' || !features[0].id) throw Error('场景功能不存在或不唯一');
    const feature = features[0], expectedType = control.feature === 'camera-tour' ? 'CameraTour' : 'FirstPersonControls';
    if (feature.type !== expectedType) throw Error('场景功能类型与运行命令不匹配');
    const fingerprint = JSON.stringify([component.option.projectData, component.option.projectSource]), runtime = scenes?.runtime(componentId);
    if (!scenes || !runtime || scenes.paused(componentId)) throw Error('三维场景尚未就绪');
    const current = () => {
        const currentSnapshot = session.getSnapshot(), latest = findComponentById(currentSnapshot.document, componentId);
        return isCurrent() && readToken() === actor && scenes.runtime(componentId) === runtime && !scenes.paused(componentId) &&
            selectedSceneMatches(currentSnapshot, componentId) && latest && JSON.stringify([latest.option.projectData, latest.option.projectSource]) === fingerprint;
    };
    await scenes.whenDocumentReady(componentId, fingerprint, signal);
    signal.throwIfAborted();
    if (!current()) throw Error('场景、选择或登录身份已变化，请重新操作');
    const scene = runtime.getScene();
    if (!scene) throw Error('三维场景尚未就绪');
    const matches = [...scene.componentManager.components.values()].filter(item => record(item.config).id === feature.id);
    const constructor = scene.componentManager.registry.get(expectedType);
    if (matches.length !== 1 || !constructor || matches[0].constructor !== constructor) throw Error('运行场景中的功能不存在或不唯一');
    const target = matches[0] as unknown as Record<string, unknown>, method = target[control.method];
    if (typeof method !== 'function') throw Error('场景功能不支持此操作');
    const result: unknown = await method.call(target);
    if (!current() || runtime.getScene() !== scene) throw Error('场景已变化，运行操作结果无法确认');
    if (result === false || record(result).success === false) throw Error(String(record(result).message || '当前场景状态不支持该操作'));
    return { accepted: true, message: control.label, componentId, command };
}
