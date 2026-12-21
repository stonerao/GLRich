import type { AgentHost } from '@w3d/agent-react/core/types';
import { applyCustomDraft, type CustomEditorSession } from '../../agent/artifacts/custom/apply';
import { CUSTOM_DRAFT_TOOL } from '@w3d/agent-react/artifacts/custom/schema';
import { hashCustomSource } from '../source';
import { readToken } from '../../../api/client';
import type { AgentCustomComponentReference } from '../../../api/agent/types';

export function customEditorHost(editor: CustomEditorSession, options: { name: string; mode: () => AgentCustomComponentReference['mode']; previewError: () => string; portalContainer: HTMLElement | null }): AgentHost {
    return { key: 'custom-component:' + editor.id, label: options.name + ' · 自定义组件', portalContainer: options.portalContainer,
        request: async input => {
            const assertEditor = () => {
                if (!editor.actor || editor.actor !== readToken() || !editor.current() || !editor.editable()) throw Error('当前组件编辑器已关闭、只读或登录身份已变化');
            };
            assertEditor();
            const currentCode = editor.source(), saved = editor.savedSource(), mode = options.mode();
            const previewError = mode === 'repair' ? options.previewError() : '';
            const [baseEditorSourceHash, expectedServerSourceHash] = await Promise.all([hashCustomSource(currentCode), hashCustomSource(saved)]);
            assertEditor();
            return { input, scope: 'COMPONENT', context: { source: 'GLOBAL_CHAT', editorKind: 'project', route: location.pathname + location.search, currentPanel: 'custom-component-editor', availableActions: [CUSTOM_DRAFT_TOOL], locale: navigator.language,
                customComponent: { componentId: editor.id, componentName: options.name, mode, currentCode, baseEditorSourceHash, expectedServerSourceHash, ...(previewError ? { previewError } : {}) } } };
        },
        execute: async () => { throw Error('自定义组件代码只能通过审核卡片保存'); },
        applyCustom: (envelope, options) => applyCustomDraft(editor, envelope, options) };
}
