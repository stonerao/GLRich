import { sceneDesignTransport } from '../artifacts/scene/api';
import { useEffect, useRef, useState } from 'react';
import type { W3DProject } from '@w3d/editor-w3d-react';
import { readToken } from '../../../api/client';
import { useAgent, useAgentHost } from '../Provider';
import { createW3DEditorAgentHost } from '@w3d/agent-react/hosts/w3d/editor';
import { createSceneDesignController, type SceneDesignController } from '@w3d/agent-react/artifacts/scene/controller';
import { SCENE_DESIGN_INTENT } from '../artifacts/scene/api';
export { createW3DEditorAgentHost } from '@w3d/agent-react/hosts/w3d/editor';
export function W3DAgentHost({ whenDocumentReady, ...props }: Parameters<typeof createW3DEditorAgentHost>[0] & { whenDocumentReady?: (document: W3DProject, signal: AbortSignal) => Promise<void> }) {
    const agent = useAgent(), ownerKey = props.ownerKey || 'w3d:' + props.projectId, [design, setDesign] = useState<SceneDesignController | null>(null);
    const settle = useRef(whenDocumentReady); settle.current = whenDocumentReady;
    const supportsDesign = Boolean(whenDocumentReady);
    useEffect(() => {
        if (!supportsDesign) { setDesign(null); return; }
        const next = createSceneDesignController({ api: sceneDesignTransport, session: props.session, projectId: props.projectId, identity: readToken, isCurrent: () => agent?.host().key === ownerKey, settle: (document, signal) => settle.current ? settle.current(document, signal) : Promise.reject(new Error('当前宿主未提供场景加载回执')) });
        setDesign(next); return () => next.dispose();
    }, [props.session, props.projectId, ownerKey, supportsDesign]);
    const host = createW3DEditorAgentHost({ ...props, whenDocumentReady }), local = host.local;
    host.sceneDesign = design || undefined;
    host.local = async input => {
        const result = await local?.(input);
        if (result) return result;
        const components = props.session.getSnapshot().document.components;
        const edit = /(?:将|把|修改|更新|调整|设置|移动|重命名)[^。；\n]*(?:改为|设为|改成|设置|位置|旋转|缩放|坐标|配置|名称|颜色)/.test(input);
        const named = components.some(component => component.name && input.includes(component.name));
        if (edit && named || !SCENE_DESIGN_INTENT.test(input)) return null;
        if (!design) throw new Error('场景设计尚未就绪');
        return design.start(input);
    };
    useAgentHost(host); return null;
}
