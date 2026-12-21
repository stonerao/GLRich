import { Button } from '@w3d/ui';
import type { PropertySummary, PropertySummaryAction } from './summaries.js';

export function PropertySummaries({ rows, onAction }: { rows: PropertySummary[]; onAction(action: PropertySummaryAction): void }) {
    return <div className="w3dr-property-summaries">{rows.map(row => <section className="w3dr-property-summary" key={row.key} aria-label={row.title}>
        <header><strong>{row.title}</strong><Button size="sm" onClick={() => onAction(row.action)}>{row.actionText}</Button></header>
        <p>{row.description}</p><dl>{row.metrics.map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}</dl>
    </section>)}</div>;
}
