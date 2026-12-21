import { createRoot } from 'react-dom/client';
import { createRef, StrictMode, useLayoutEffect, useState, type Ref } from 'react';
import { UIProvider } from '@w3d/ui';
import { W3DEditor, type W3DEditorHandle, type W3DEditorProps } from './ui/Editor.js';

function EmbeddedEditor({ editorRef, onCommit, ...props }: Omit<W3DEditorProps, 'ref'> & { editorRef: Ref<W3DEditorHandle>; onCommit(): void }) {
    const [portal, setPortal] = useState<HTMLDivElement | null>(null);
    useLayoutEffect(onCommit, [onCommit]);
    return <UIProvider portalContainer={portal}><W3DEditor {...props} ref={editorRef} /><div className="mogl-portal" ref={setPortal} /></UIProvider>;
}

export function mountReactW3DEditor(element: HTMLElement, options: Omit<W3DEditorProps, 'ref'>) {
    const root = createRoot(element);
    const ref = createRef<W3DEditorHandle>();
    let disposed = false;
    let current = options;
    const listeners = new Set<() => void>();
    const notify = () => listeners.forEach(listener => listener());
    let unsubscribe = current.session.subscribe(notify);
    let renderTicket = 0, committedTicket = 0;
    const render = () => { const ticket = ++renderTicket; root.render(<StrictMode><EmbeddedEditor {...current} editorRef={ref} onCommit={() => { committedTicket = ticket; }} /></StrictMode>); };
    render();
    const editorHandle = () => {
        if (!ref.current || disposed) throw new Error('三维编辑器尚未挂载或已卸载');
        if (committedTicket !== renderTicket) throw new Error('三维编辑器正在更新，请稍后重试');
        return ref.current;
    };
    const mounted = { element,
        getSnapshot: () => current.session.getSnapshot(),
        getRuntime: () => disposed || committedTicket !== renderTicket ? null : ref.current?.getRuntime() ?? null,
        getSceneInstance: () => editorHandle().getSceneInstance(),
        executeW3DAction: (action: unknown) => editorHandle().executeW3DAction(action),
        executeW3DActions: (...args: Parameters<W3DEditorHandle['executeW3DActions']>) => editorHandle().executeW3DActions(...args),
        executeW3DAgentCommand: (...args: Parameters<W3DEditorHandle['executeW3DAgentCommand']>) => editorHandle().executeW3DAgentCommand(...args),
        listSceneComponents: () => editorHandle().listSceneComponents(),
        executeComponentCommand: (...args: Parameters<W3DEditorHandle['executeComponentCommand']>) => editorHandle().executeComponentCommand(...args),
        executeVariableCommand: (command: Parameters<W3DEditorHandle['executeVariableCommand']>[0]) => editorHandle().executeVariableCommand(command),
        executeExplodedViewAction: (...args: Parameters<W3DEditorHandle['executeExplodedViewAction']>) => editorHandle().executeExplodedViewAction(...args),
        startExplodedView: (id?: string) => editorHandle().startExplodedView(id), resetExplodedView: (id?: string) => editorHandle().resetExplodedView(id),
        getSerializedProjectData: (options?: Parameters<W3DEditorHandle['getSerializedProjectData']>[0]) => editorHandle().getSerializedProjectData(options),
        hasUnsavedProjectChanges: () => editorHandle().hasUnsavedProjectChanges(),
        handleKeyboardShortcut: (event: Parameters<W3DEditorHandle['handleKeyboardShortcut']>[0]) => editorHandle().handleKeyboardShortcut(event),
        whenDocumentReady: (...args: Parameters<W3DEditorHandle['whenDocumentReady']>) => editorHandle().whenDocumentReady(...args),
        importProject: (text: string) => editorHandle().importProject(text),
        exportProject: () => editorHandle().exportProject(),
        requestImport: () => editorHandle().requestImport(),
        requestReload: () => editorHandle().requestReload(),
        executeUICommand: (command: Parameters<W3DEditorHandle['executeUICommand']>[0]) => editorHandle().executeUICommand(command),
        execute: (command: Parameters<W3DEditorHandle['execute']>[0]) => editorHandle().execute(command),
        focus: (id?: string) => editorHandle().focus(id),
        openPanel: (params: Parameters<W3DEditorHandle['openPanel']>[0]) => editorHandle().openPanel(params),
        openAssetLibrary: (params: Parameters<W3DEditorHandle['openAssetLibrary']>[0]) => editorHandle().openAssetLibrary(params),
        openSceneAssetPicker: (params: Parameters<W3DEditorHandle['openSceneAssetPicker']>[0]) => editorHandle().openSceneAssetPicker(params),
        openComponentAssetPicker: (params: Parameters<W3DEditorHandle['openComponentAssetPicker']>[0]) => editorHandle().openComponentAssetPicker(params),
        closeComponentAssetPicker: () => editorHandle().closeComponentAssetPicker(),
        getLoadedAssets: () => editorHandle().getLoadedAssets(),
        openComponentEditorSection: (params: Parameters<W3DEditorHandle['openComponentEditorSection']>[0]) => editorHandle().openComponentEditorSection(params),
        openModelBakedLighting: (params: Parameters<W3DEditorHandle['openModelBakedLighting']>[0]) => editorHandle().openModelBakedLighting(params),
        openManager: (params: Parameters<W3DEditorHandle['openManager']>[0]) => editorHandle().openManager(params),
        callComponentMethod: (...args: Parameters<W3DEditorHandle['callComponentMethod']>) => editorHandle().callComponentMethod(...args),
        waitComponentReady: (...args: Parameters<W3DEditorHandle['waitComponentReady']>) => editorHandle().waitComponentReady(...args),
        setLeftPanelTab: (tab: string) => editorHandle().setLeftPanelTab(tab),
        getLeftPanelTab: () => editorHandle().getLeftPanelTab(),
        setPanelVisibility: (panels: Parameters<W3DEditorHandle['setPanelVisibility']>[0]) => editorHandle().setPanelVisibility(panels),
        getPanelVisibility: () => editorHandle().getPanelVisibility(),
        async save() { await editorHandle().save(); },
        subscribe(listener: () => void) { if (disposed) throw new Error('三维编辑器已卸载'); listeners.add(listener); return () => { listeners.delete(listener); }; },
        update(next: Partial<Omit<W3DEditorProps, 'ref'>>) {
            if (disposed) throw new Error('三维编辑器已卸载');
            const previousSession = current.session; current = { ...current, ...next };
            if (previousSession !== current.session) { unsubscribe(); unsubscribe = current.session.subscribe(notify); notify(); }
            render();
        },
        unmount() { if (!disposed) { disposed = true; unsubscribe(); listeners.clear(); root.unmount(); } }
    };
    return mounted satisfies W3DEditorHandle;
}
