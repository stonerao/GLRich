import { useState } from 'react';
import { Button, Textarea } from '@w3d/ui';
import type { ProcessDraft } from './draft';
import { parseProcessGraph, processIssues, type ProcessGraph } from './model';

export function ProcessGraphJson({ graph, draft, change }: { graph: unknown; draft: ProcessDraft; change: (graph: ProcessGraph) => void }) {
    const [input, setInput] = useState(''), [base, setBase] = useState<string | null>(null), [notice, setNotice] = useState('');
    return <><p className="muted">用于可信工程数据交换。先读取当前结构，编辑后校验并导入；日常编辑使用节点、端口和连接表单。</p>
        <Button size="sm" onClick={() => { setBase(JSON.stringify(graph)); setInput(JSON.stringify(graph, null, 2)); setNotice(''); }}>读取当前结构</Button>
        <Textarea aria-label="工艺结构 JSON" value={input} rows={18} onChange={event => setInput(event.target.value)} />
        <Button size="sm" disabled={base === null} onClick={() => {
            try {
                if (draft.getSnapshot().graph) throw Error('请先应用或取消画布中的本地编辑');
                if (JSON.stringify(graph) !== base) throw Error('工艺结构已改变，请重新读取后编辑');
                const next = parseProcessGraph(JSON.parse(input)), issues = processIssues(next); if (issues.length) throw Error(issues.join('；'));
                change(next); setBase(JSON.stringify(next)); setNotice('工艺结构已应用到预览，状态数据保持不变');
            } catch (reason) { setNotice('未应用：' + (reason instanceof Error ? reason.message : '结构无效')); }
        }}>校验并导入结构</Button>{notice && <p role="status">{notice}</p>}
    </>;
}
