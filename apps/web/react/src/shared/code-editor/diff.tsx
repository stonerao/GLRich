import { useEffect, useRef, useState } from 'react';
import { loadCodeEditor } from './runtime';

export function CodeDiff({ before, after }: { before: string; after: string }) {
    const host = useRef<HTMLDivElement>(null), [failed, setFailed] = useState(false);
    useEffect(() => {
        let disposed = false;
        const resources: { dispose: () => void }[] = [];
        void loadCodeEditor('javascript').then(monaco => {
            if (disposed || !host.current) return;
            const original = monaco.editor.createModel(before, 'javascript'); resources.push(original);
            const modified = monaco.editor.createModel(after, 'javascript'); resources.push(modified);
            const diff = monaco.editor.createDiffEditor(host.current, {
                readOnly: true, originalEditable: false, automaticLayout: true, renderSideBySide: false, diffWordWrap: 'on',
                scrollBeyondLastLine: false, minimap: { enabled: false }, renderOverviewRuler: false,
            });
            resources.push(diff);
            diff.setModel({ original, modified });
        }).catch(() => { if (!disposed) setFailed(true); });
        return () => { disposed = true; for (const resource of resources.reverse()) resource.dispose(); };
    }, [before, after]);
    return failed ? <div className="mogl-code-ai-fallback"><section><h4>修改前</h4><pre>{before}</pre></section><section><h4>修改后</h4><pre>{after}</pre></section></div>
        : <div className="mogl-code-ai-diff" aria-label="代码修改差异" ref={host} />;
}
