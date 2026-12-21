import { Button, TaskPlan, type TaskPlanStep } from '@w3d/ui';

export function TaskPlanReview({ prompt, statusLabel, steps, busy, onCancel, onConfirm }: {
    prompt: string; statusLabel: string; steps: readonly TaskPlanStep[]; busy: boolean;
    onCancel: () => void; onConfirm: () => void;
}) {
    return <TaskPlan title="Agent 任务" eyebrow="计划审查" prompt={prompt} statusLabel={statusLabel} steps={steps}
        actions={<><Button disabled={busy} onClick={onCancel}>取消计划</Button><Button variant="primary" loading={busy} onClick={onConfirm}>确认计划</Button></>} />;
}
