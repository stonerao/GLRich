import { useState, type ReactNode } from 'react';
import { Button } from '@w3d/ui';
import { copyText } from '../../../../shared/clipboard';
import './legacy-callback-review.css';

export function LegacyCallbackReview({ label, location, source, status, serialized, children }: { label: string; location: string; source: string; status: string; serialized: boolean; children?: ReactNode }) {
    const [copy, setCopy] = useState<{ source: string; message: string; error: boolean } | null>(null);
    return <article className="screen-table-callback-review">
        <div className="screen-table-callback-heading"><strong>{label}</strong><small>{location}</small><span>{status}</span></div>
        {children && <div className="chart-data-actions">{children}</div>}
        <details><summary>查看旧代码</summary>
            {!serialized && <p className="muted">函数文本不包含运行时捕获的外部变量，请结合数据来源核对。</p>}
            <pre className="screen-table-callback-code" tabIndex={0}><code>{source}</code></pre>
            <Button size="sm" variant="secondary" onClick={() => { void copyText(source).then(() => setCopy({ source, message: '代码已复制', error: false }), () => setCopy({ source, message: '复制失败，可选择代码手动复制。', error: true })); }}>复制代码</Button>
            {copy?.source === source && <span role={copy.error ? 'alert' : 'status'} className={copy.error ? 'form-error' : 'muted'}>{copy.message}</span>}
        </details>
    </article>;
}
