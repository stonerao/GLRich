import { useId, useState } from 'react';
import { Button, TaskPlan, type TaskPlanStep } from '@w3d/ui';

const steps: TaskPlanStep[] = [
    { id: 'read', title: '读取当前数据绑定', description: '分析指标组件和现有数据源。', state: 'completed' },
    { id: 'draft', title: '创建数据草稿', description: '不会立即修改线上页面。', state: 'active' },
    { id: 'apply', title: '应用并生成快照', description: '确认后写入。', state: 'pending' }
];

export function AgentShowcase() {
    const titleId = useId();
    const [plan, setPlan] = useState<'draft' | 'confirmed' | 'cancelled'>('draft');
    return <section className="ui-agent-showcase" aria-labelledby={titleId}>
        <header><p className="eyebrow">07 / AGENT</p><h2 id={titleId}>Agent 任务面板</h2><p className="muted">浮窗展示任务步骤、风险与确认操作，画布仍可使用。</p></header>
        <div className="ui-agent-preview">
            <div className="ui-agent-canvas" role="img" aria-label="编辑器画布示意">
                <div className="ui-agent-canvas-heading">运行总览 · 画布</div>
                <div className="ui-agent-canvas-layout" aria-hidden="true"><div><span /><span /><span /></div><div /><div /><div /></div>
            </div>
            <div className="ui-agent-preview-plan"><TaskPlan title="Agent 任务样例" eyebrow="计划审查" prompt="将当前页面的园区指标改为实时数据，并保留原有布局。"
                statusLabel={plan === 'draft' ? '需要确认' : plan === 'confirmed' ? '示例已确认' : '示例已取消'} statusTone={plan === 'confirmed' ? 'success' : 'warning'} steps={steps}
                actions={plan === 'draft' ? <><Button onClick={() => setPlan('cancelled')}>取消</Button><Button variant="primary" onClick={() => setPlan('confirmed')}>确认样例</Button></> : <Button onClick={() => setPlan('draft')}>重置样例</Button>} /></div>
        </div>
    </section>;
}
