import { useEffect, useRef } from 'react';
import { findComponentById, record, type DataRecord } from '@w3d/screen-core';
import { normalizeW3DProject } from '@w3d/editor-w3d-react/core';
import {
    executeRuntimeVariableCommand,
    executeRuntimeComponentCommand,
    listRuntimeComponents
} from '@w3d/editor-w3d-react/host';
import { usePageControlContext } from '../data/provider';
import { useEmbeddedScenes } from './scope';
import { installLegacySceneCommands } from './legacy-commands';

const emptyOption: DataRecord = {};
export function useSceneRuntimeCommands(id: string, project: DataRecord, enabled: boolean, option: DataRecord = emptyOption) {
    const page = usePageControlContext(), events = page?.scope.events,
        scenes = useEmbeddedScenes(),
        latestProject = useRef(project), latestPage = useRef(page), latestOption = useRef(option);
    latestProject.current = project; latestPage.current = page; latestOption.current = option;
    useEffect(() => {
        if (!events || !scenes || !enabled) return;
        let active = true;
        const controller = new AbortController();
        const source = { getSnapshot: () => ({ document: normalizeW3DProject(latestProject.current) }) };
        const runComponent = async (command: unknown, expectedProject: DataRecord, stillCurrent: () => boolean = () => true) => {
            const runtime = scenes.runtime(id), request = record(command).requestId;
            if (!runtime || scenes.paused(id)) return { success: false, reason: 'scene_not_initialized', ...(typeof request === 'string' ? { requestId: request } : {}) };
            await scenes.whenProjectReady(id, expectedProject, controller.signal);
            const current = () =>
                active &&
                latestProject.current === expectedProject &&
                scenes.runtime(id) === runtime &&
                !scenes.paused(id) && stillCurrent()
                    ? runtime
                    : null;
            if (!current()) return { success: false, reason: 'scene_changed', ...(typeof request === 'string' ? { requestId: request } : {}) };
            return executeRuntimeComponentCommand(source, current, record(command), controller.signal);
        };
        const executeComponentCommand = (command: unknown) => runComponent(command, latestProject.current);
        const runVariable = async (command: unknown, expectedProject: DataRecord, stillCurrent: () => boolean = () => true) => {
            const runtime = scenes.runtime(id);
            if (!runtime || scenes.paused(id)) return { success: false, reason: 'scene_not_initialized' };
            await scenes.whenProjectReady(id, expectedProject, controller.signal);
            if (!active || latestProject.current !== expectedProject || scenes.runtime(id) !== runtime || scenes.paused(id) || !stillCurrent())
                return { success: false, reason: 'scene_changed' };
            return executeRuntimeVariableCommand(runtime, record(command));
        };
        const executeExplodedViewAction = (action: unknown = 'start', componentId: unknown = '') =>
            executeComponentCommand({ componentType: 'ExplodedView', componentId, method: action === 'reset' ? 'reset' : 'start' });
        const release = events.acquireMethods(id, {
            executeW3DCommand: executeComponentCommand,
            executeComponentCommand,
            executeExplodedViewAction,
            startExplodedView: componentId => executeExplodedViewAction('start', componentId),
            resetExplodedView: componentId => executeExplodedViewAction('reset', componentId),
            listSceneComponents: () =>
                listRuntimeComponents(source, active && !scenes.paused(id) && scenes.isProjectReady(id, latestProject.current) ? scenes.runtime(id) || null : null),
            async executeVariableCommand(command) {
                const receipt = await runVariable(command, latestProject.current);
                if (!receipt.success) throw Error(String(receipt.message || receipt.reason || '写入三维变量失败'));
                return receipt;
            }
        });
        const releaseLegacy = installLegacySceneCommands({
            id, events, option: latestOption.current, document: () => latestPage.current?.document, project: () => latestProject.current,
            sceneIssue(expectedProject, fingerprint) {
                const currentDocument = latestPage.current?.document, binding = scenes.readiness(id);
                const current = currentDocument && findComponentById(events.projectInput(currentDocument), id);
                if (latestProject.current !== expectedProject || !current || JSON.stringify([current.option.projectData, current.option.projectSource]) !== fingerprint ||
                    binding && (binding.project !== expectedProject || binding.fingerprint !== fingerprint)) return 'scene_changed';
                return !binding || !scenes.runtime(id) || scenes.paused(id) ? 'scene_not_initialized' : '';
            },
            component: runComponent, variable: runVariable
        });
        return () => {
            active = false;
            controller.abort();
            releaseLegacy();
            release();
        };
    }, [events, scenes, id, enabled]);
}
