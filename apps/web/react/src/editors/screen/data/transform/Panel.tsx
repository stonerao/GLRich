import { useMemo, useState } from 'react';
import type { DataRecord, ScreenComponent } from '@w3d/screen-core';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import type { DataResponse } from '../runtime';
import { previewTransform, transformSource, transformSummary } from './model';

export function TransformOverview({ config, filter, clear }: { config: DataRecord; filter: string; clear: () => void }) {
    const [confirming, setConfirming] = useState(false);
    return <section className="screen-request-section" aria-label="数据整理摘要"><p>{transformSummary(config, filter)}</p>
        <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>清空整理和脚本</Button>
        <Dialog open={confirming} onOpenChange={setConfirming}><DialogContent title="清空数据整理" description="清空当前草稿的数据整理、模板匹配和高级脚本，确认应用后可撤销。">
            <div className="screen-request-actions"><Button variant="secondary" onClick={() => setConfirming(false)}>保留配置</Button><Button onClick={() => { clear(); setConfirming(false); }}>确认清空</Button></div>
        </DialogContent></Dialog>
    </section>;
}

export function TransformPreview({ config, filter, source, component }: { config: DataRecord; filter: string; source?: DataResponse & { available?: boolean }; component?: ScreenComponent }) {
    const value = useMemo(() => {
        try {
            if (!source || source.available === false) return { preview: undefined, error: '' };
            const preview = previewTransform(config, source, component, filter);
            return { preview, visualText: JSON.stringify(preview.visual, null, 2) ?? 'undefined', resultText: JSON.stringify(preview.result, null, 2) ?? 'undefined', error: '' };
        }
        catch (reason) { return { preview: undefined, error: reason instanceof Error ? reason.message : '数据整理预览失败' }; }
    }, [config, filter, source?.data, source?.response, source?.available, component?.chartConfig, component?.key]);
    return <aside className="screen-transform-preview" aria-label="数据整理即时预览">
        <h3>即时预览</h3>
        {value.error && <p className="form-error" role="alert">{value.error}</p>}
        {value.preview ? <><p className="muted" role="status">当前选中 {transformSource(config, source).rows} 条，整理后 {value.preview.rows} 条</p>
            <section><h4>组件装配结果</h4><pre className="screen-request-preview" aria-label="数据整理结果">{value.visualText}</pre></section>
            <section><h4>高级脚本结果</h4><pre className="screen-request-preview" aria-label="数据脚本结果">{value.resultText}</pre></section>
        </> : !value.error && <p className="muted">暂无来源数据，发送请求后查看预览。</p>}
        <details><summary>原始返回</summary><pre className="screen-request-preview" aria-label="数据整理原始返回">{JSON.stringify(source?.response, null, 2) ?? 'undefined'}</pre></details>
    </aside>;
}
