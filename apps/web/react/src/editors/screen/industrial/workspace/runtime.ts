import { createSceneControlHandler } from '../../w3d/controls/scene';
import { bindIndustrialControls } from '../controls/runtime';
import { bindProductionRuntime } from '../production/runtime';
import { executeCameraBrowser, type CameraBrowserCommand } from '../../monitor/camera/runtime';
import type { IndustrialHost } from '../../w3d/industrial/host';
import type { IndustrialVisualCommand } from '../controls/model';
import type { ProductionCommand } from '../production/runtime';
import type { SceneControl } from '../../w3d/controls/scene';
import type { IndustrialSessionCommand } from '@w3d/contracts/schemas';

export function createWorkspaceRuntime(id: string, getScene: () => any, getHost: () => IndustrialHost | undefined) {
    let current: any = null, controls = bindIndustrialControls(getScene), production = bindProductionRuntime(id, getScene), sceneControls = createSceneControlHandler();
    const productionAdapters = new Set([production]);
    const sync = () => {
        const scene = getScene(); if (!scene) throw Error('三维运行场景尚未就绪');
        if (current && current !== scene) { controls.dispose(); production.dispose(); sceneControls.dispose(); controls = bindIndustrialControls(getScene); production = bindProductionRuntime(id, getScene); productionAdapters.add(production); sceneControls = createSceneControlHandler(); }
        current = scene; return scene;
    };
    return {
        async request(input: Record<string, any>) {
            const signal = input.signal as AbortSignal | undefined; signal?.throwIfAborted();
            const scene = sync(), host = getHost(); let value: any;
            switch (input.operation) {
                case 'control': value = await sceneControls(scene, input.control as SceneControl); break;
                case 'production': {
                    const command = input.production as ProductionCommand & { owner?: string };
                    value = await production.execute(command, command.owner ? { owner: command.owner } : undefined); break;
                }
                case 'cameraBrowser':
                    if (!host) throw Error('工业会话尚未连接');
                    value = await executeCameraBrowser(scene, host.getStatus(), input.cameraBrowser as CameraBrowserCommand); break;
                case 'industrial': {
                    if (!host) throw Error('工业运行宿主尚未启用');
                    const command = input.industrial, runtime = scene.getRuntimeService('industrial');
                    switch (command.action) {
                        case 'controls': value = await controls.execute({ action: 'inspect' }, host.getStatus()); break;
                        case 'visual': value = await controls.execute(command.visual as IndustrialVisualCommand, host.getStatus()); break;
                        case 'command': value = await host.command(command.command as IndustrialSessionCommand); break;
                        case 'status': value = host.getStatus(); break;
                        case 'ready': value = await host.ready(); break;
                        case 'refresh': value = await host.refresh(); break;
                        case 'facts': value = await runtime.setBusinessFacts(command.facts); break;
                        case 'workspace': value = runtime.getBusinessWorkspace(command.query || {}); break;
                        case 'details': value = runtime.getObjectDetails(command.ref, command.query || {}); break;
                        case 'process': {
                            const process = scene.getRuntimeService('processSpace'), action = command.process;
                            if (!process) throw Error('工序空间尚未配置，请检查场景模型引用');
                            const actions: Record<string, () => unknown> = {
                                inspect: () => process.getStatus(), view: () => process.setView(action.view || {}), filters: () => process.setFilters(action.filters || {}),
                                select: () => process.selectEntity(action.ref), focus: () => process.focusEntity(action.ref), show: () => process.show(), hide: () => process.hide(),
                                animations: () => process.setAnimations(action.enabled), resetLabels: () => process.resetLabels(), expandArea: () => process.expandArea(action.area),
                                checkpoints: () => process.getCheckpoints(), checkpoint: () => process.focusCheckpoint(action.index)
                            };
                            if (!actions[action.action]) throw Error('未知工序空间动作');
                            value = await actions[action.action](); break;
                        }
                        default: throw Error('尚未接通该工业运行操作');
                    }
                    break;
                }
                default: throw Error('尚未接通该场景运行操作');
            }
            signal?.throwIfAborted(); if (getScene() !== scene) throw Error('运行场景已替换，请重新操作');
            // 工序空间沿用旧桥的收据约定，false 也可表示已隐藏或已关闭动画。
            const processState = input.operation === 'industrial' && input.industrial.action === 'process';
            return { success: processState || value !== false, value };
        },
        async releaseProduction(owner: string) { await Promise.all([...productionAdapters].map(adapter => adapter.releaseOwner(owner))); },
        dispose() { controls.dispose(); for (const adapter of productionAdapters) adapter.dispose(); productionAdapters.clear(); sceneControls.dispose(); current = null; }
    };
}
