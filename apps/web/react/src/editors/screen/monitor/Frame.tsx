import type { ReactNode } from 'react';
import { AnalysisFrame } from '../charts/analysis/Frame';
import type { MonitorOption } from './types';
import { resolveStatus, statusSymbols, type StatusRule } from './status';
import './style.css';

export function MonitorFrame({ option, stale, normalSubtitle, toolbar, footer, children }: { option: MonitorOption; stale: boolean; normalSubtitle?: ReactNode; toolbar?: ReactNode; footer?: ReactNode; children: ReactNode }) {
    return <div className="screen-monitor"><AnalysisFrame option={option} subtitle={option.dataMode === 'sample' ? '示例数据' : stale ? '数据已过期' : normalSubtitle} toolbar={toolbar} footer={footer}>{children}</AnalysisFrame></div>;
}
export function StatusBadge({ value, rules }: { value: unknown; rules: StatusRule[] }) { const status = resolveStatus(value, rules); return <span className="monitor-status-badge" data-tone={status.tone}><span aria-hidden="true">{statusSymbols[status.tone]}</span>{status.label}</span>; }
export function MonitorMessage({ children }: { children?: ReactNode }) { return children ? <div className="chart-analysis-state" role="status">{children}</div> : null; }
