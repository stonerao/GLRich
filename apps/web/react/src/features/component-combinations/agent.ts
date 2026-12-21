import { findComponent, walkComponents } from '@w3d/screen-core';
import type { AgentHost } from '@w3d/agent-react/core/types';
import { applyCombinationDraft, type CombinationEditorContext } from '../agent/artifacts/combination/apply';
import { COMBINATION_DRAFT_TOOL } from '@w3d/agent-react/artifacts/combination/schema';
import { screenRenderers } from '../../editors/screen/registry';
import { definitionFromDocument, hashCombinationDefinition } from './model';

export function combinationEditorHost(editor: CombinationEditorContext, manualBusy: () => boolean, prepareInput?: () => void): AgentHost {
    return { key: 'component-combination:' + editor.id, label: '组件组合编辑器', combinationTarget: editor.id,
        request: async input => {
            if (!editor.current() || !editor.editable() || manualBusy()) throw Error('当前组合编辑器已关闭、只读或正在保存');
            prepareInput?.();
            const snapshot = editor.controller.session.getSnapshot(), saved = editor.controller.getSaved();
            const definition = definitionFromDocument(saved.definition, snapshot.document);
            const [baseDefinitionHash, savedHash] = await Promise.all([hashCombinationDefinition(definition), hashCombinationDefinition(saved.definition)]);
            if (!editor.current() || snapshot.document !== editor.controller.session.getSnapshot().document || saved !== editor.controller.getSaved()) throw Error('组合正在变化，请重新发起生成');
            if (baseDefinitionHash !== savedHash) throw Error('当前组合有未保存修改，请先保存后再让 Agent 生成');
            const availableComponents = Object.keys(screenRenderers).map(key => ({ key, entry: findComponent(key) })).filter(item => item.key !== 'W3DEditor' && item.entry?.visibility === 'public' && !item.entry.metadata.disabled).map(({ key, entry }) => ({ key, type: key, name: entry!.metadata.title, category: entry!.metadata.categoryName }));
            return { input, scope: 'COMPONENT', context: { source: 'GLOBAL_CHAT', editorKind: 'chart', route: location.pathname + location.search, currentPanel: 'component-combination-editor', availableActions: [COMBINATION_DRAFT_TOOL], locale: navigator.language,
                componentCombination: { combinationId: editor.id, combinationName: String(snapshot.document.editCanvasConfig.projectName || saved.name), baseDefinitionHash, replaceCurrent: true,
                    canvas: { width: Number(snapshot.document.editCanvasConfig.width), height: Number(snapshot.document.editCanvasConfig.height) },
                    components: [...walkComponents(snapshot.document.componentList)].slice(0, 80).map(component => ({ id: component.id, name: String(component.chartConfig?.title || component.key), type: String(component.key || component.chartConfig?.key), x: component.attr.x, y: component.attr.y, w: component.attr.w, h: component.attr.h, zIndex: Number(component.attr.zIndex || 0) })),
                    availableComponents: availableComponents.slice(0, 160) } } };
        },
        execute: async () => { throw Error('组件组合只能通过草稿评审卡片确认应用'); },
        applyCombination: async (envelope, options) => { prepareInput?.(); return applyCombinationDraft(editor, envelope, options); } };
}
