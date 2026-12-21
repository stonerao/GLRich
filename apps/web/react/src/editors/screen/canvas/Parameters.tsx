import { record, type ScreenSession } from '@w3d/screen-core';
import { Button, FieldRow, Input, PanelHeader } from '@w3d/ui';
import { StructuredFields } from '../layout/Structured';

export function PageParameters({ session, disabled, run }: { session: ScreenSession; disabled: boolean; run: (action: () => unknown) => void }) {
    const parameters = session.getSnapshot().document.editCanvasConfig.pageParams;
    const change = (update: (parameters: unknown[]) => void) => run(() => session.execute({ label: '修改页面参数' }, document => {
        const next = [...(Array.isArray(document.editCanvasConfig.pageParams) ? document.editCanvasConfig.pageParams : [])];
        update(next); document.editCanvasConfig.pageParams = next;
    }));
    return <section className="screen-page-parameters" aria-label="页面参数设置"><PanelHeader title="页面参数" />
        <p className="muted">优先读取当前页面收到的路由参数，缺少时使用默认值。子页面的参数名直接填写，例如 deviceId。</p>
        {parameters && !Array.isArray(parameters) ? <StructuredFields label="历史页面参数" value={parameters} disabled={disabled} change={value => run(() => session.execute({ label: '修改页面参数' }, document => { document.editCanvasConfig.pageParams = value; }))} /> : <>
            {(Array.isArray(parameters) ? parameters : []).map((value, index) => {
                const parameter = record(value);
                return <details key={index} className="screen-page-parameter" open><summary>{String(parameter.label || parameter.key || '未命名参数')}<Button size="sm" variant="ghost" disabled={disabled} aria-label={'删除页面参数 ' + (index + 1)} onClick={event => { event.preventDefault(); change(next => { next.splice(index, 1); }); }}>删除</Button></summary>
                    {([['key', '参数名'], ['label', '显示名称'], ['defaultValue', '默认值'], ['description', '描述']] as const).map(([field, label]) => <FieldRow key={field} label={label}>
                        <Input key={index + ':' + String(parameter[field] ?? '')} aria-label={'页面参数' + (index + 1) + label} defaultValue={String(parameter[field] ?? '')} disabled={disabled}
                            onBlur={event => { const value = event.target.value; if (value !== String(parameter[field] ?? '')) change(next => { next[index] = { ...record(next[index]), [field]: value }; }); }} />
                    </FieldRow>)}
                </details>;
            })}
            {!Array.isArray(parameters) || !parameters.length ? <p className="muted">暂无页面参数</p> : null}
            <Button size="sm" disabled={disabled} onClick={() => change(next => { next.push({ key: '', label: '', defaultValue: '', description: '' }); })}>添加页面参数</Button>
        </>}
    </section>;
}
