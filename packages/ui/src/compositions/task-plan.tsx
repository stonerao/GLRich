import { useId, type ComponentProps, type ReactNode } from 'react';
import { Badge } from '../primitives/input.js';
import { cx } from '../utils.js';

export type TaskPlanStepState = 'pending' | 'active' | 'completed' | 'failed';
export interface TaskPlanStep {
    id?: string;
    title: ReactNode;
    description?: ReactNode;
    state?: TaskPlanStepState;
    meta?: ReactNode;
}
export interface TaskPlanProps extends Omit<ComponentProps<'section'>, 'title'> {
    title?: ReactNode;
    eyebrow?: ReactNode;
    prompt?: ReactNode;
    statusLabel?: ReactNode;
    statusTone?: ComponentProps<typeof Badge>['tone'];
    steps?: readonly TaskPlanStep[];
    actions?: ReactNode;
}

const stepLabels: Record<TaskPlanStepState, string> = { pending: '待执行', active: '进行中', completed: '已完成', failed: '未完成' };

export function TaskPlan({ title = 'Agent 任务', eyebrow, prompt, statusLabel = '草稿', statusTone = 'warning', steps = [], actions, children, className, 'aria-label': label, 'aria-labelledby': labelledBy, ...props }: TaskPlanProps) {
    const titleId = useId();
    return <section {...props} className={cx('mogl-task-plan', className)} aria-label={label} aria-labelledby={labelledBy || (label ? undefined : titleId)}>
        <header className="mogl-task-plan-header"><div>{eyebrow != null && eyebrow !== false && eyebrow !== '' && <p className="mogl-task-plan-eyebrow">{eyebrow}</p>}<h3 id={titleId}>{title}</h3></div>
            {statusLabel != null && <Badge tone={statusTone}>{statusLabel}</Badge>}
        </header>
        <div className="mogl-task-plan-body">{prompt != null && prompt !== false && prompt !== '' && <div className="mogl-task-plan-prompt">{prompt}</div>}
            {steps.length > 0 && <ol className="mogl-task-plan-steps">{steps.map((step, index) => <li key={step.id ?? index} data-state={step.state} aria-current={step.state === 'active' ? 'step' : undefined}>
                <span className="mogl-task-plan-index" aria-hidden="true">{index + 1}</span><div className="mogl-task-plan-step-content">
                    <div className="mogl-task-plan-step-heading"><strong>{step.title}</strong>{step.meta}</div>
                    {step.state && <small className="mogl-task-plan-step-state">{stepLabels[step.state]}</small>}
                    {step.description != null && <div className="mogl-task-plan-step-description">{step.description}</div>}
                </div>
            </li>)}</ol>}
            {children}
        </div>
        {actions != null && actions !== false && <footer className="mogl-task-plan-actions">{actions}</footer>}
    </section>;
}
