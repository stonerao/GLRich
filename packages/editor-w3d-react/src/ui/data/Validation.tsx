import { Badge } from '@w3d/ui';
import { asRecord } from '../../core/index.js';

export function DataValidation({ value }: { value: unknown }) {
    const result = asRecord(value), rows = (key: string) => (Array.isArray(result[key]) ? result[key] : []).map(String), metrics = (Array.isArray(result.metrics) ? result.metrics : []).map(asRecord);
    return <section className="w3dr-data-validation" aria-label="数据结构校验"><h4><Badge>{String(result.title || '结构校验')}</Badge></h4><p>{String(result.summary || '')}</p><div className="w3dr-device-actions">{metrics.map((metric, index) => <Badge key={index}>{String(metric.label)}：{String(metric.value)}</Badge>)}</div>{['errors', 'warnings', 'passes'].map(key => <div key={key}>{rows(key).map((message, index) => <p key={index} className={key === 'errors' ? 'w3dr-error' : 'w3dr-property-message'}>{message}</p>)}</div>)}</section>;
}
