import { useEffect, useState } from 'react';
import type { DataRecord, ScreenComponent } from '@w3d/screen-core';
import { collectSourceFieldOptions, type DataTransformTemplateBindingItem } from '@w3d/screen-core/data';
import { Button, CommitTextField, FieldRow, Switch } from '@w3d/ui';
import { TemplateBindings } from './Bindings';
import { templateBindingRows } from './targets';
import { bindingSourceRoot } from './source';
import { loadDefaultTemplate, resolveBindingTemplate } from './defaults';

interface TemplateFieldsProps {
    config: DataRecord; template: unknown; source?: { data: unknown; response: unknown }; change: (config: DataRecord) => void; component?: ScreenComponent; transform: DataRecord;
}

export function TemplateBindingSettings(props: TemplateFieldsProps) {
    const { component, template, config, change } = props;
    const [loaded, setLoaded] = useState<{ component: typeof component; input: unknown; template: unknown; error: string } | null>(null);
    useEffect(() => {
        let active = true;
        const load = component ? loadDefaultTemplate(component) : Promise.resolve(template === undefined ? {} : template);
        void load.then(value => { if (active) setLoaded({ component, input: template, template: value, error: '' }); })
            .catch(reason => { if (active) setLoaded({ component, input: template, template: template === undefined ? {} : template, error: reason instanceof Error ? reason.message : '默认模板加载失败' }); });
        return () => { active = false; };
    }, [component, template]);
    const loading = !loaded || loaded.component !== component || loaded.input !== template;
    const defaults = loading ? template : loaded.template;
    const pending = config.template === undefined && (loading || config.enabled === true);
    useEffect(() => {
        if (!loading && config.enabled === true && config.template === undefined) change({
            ...config, template: structuredClone(defaults), bindings: templateBindingRows(defaults, Array.isArray(config.bindings) ? config.bindings : [])
        });
    }, [loading, config, defaults, component, change]);
    return <fieldset className="screen-template-bindings" disabled={pending} data-template-loading={pending && config.enabled === true ? 'true' : undefined}><legend className="sr-only">组件模板绑定</legend>
        <FieldRow label="按模板绑定"><Switch aria-label="按模板绑定数据" disabled={pending} checked={Boolean(config.enabled)} onCheckedChange={enabled => {
            const current = resolveBindingTemplate(config, defaults);
            change({ ...config, enabled, ...(enabled ? { template: structuredClone(current), bindings: templateBindingRows(current, Array.isArray(config.bindings) ? config.bindings : []) } : {}) });
        }} /></FieldRow>
        {pending && <p className="muted" role="status">正在加载组件默认模板…</p>}
        {!loading && loaded.error && <p className="form-error" role="alert">{loaded.error}，可继续使用当前模板，重新打开后重试。</p>}
        {config.enabled === true && <TemplateBindingFields {...props} template={defaults} />}
    </fieldset>;
}

export function TemplateBindingFields({ config, template, source, change, component, transform }: TemplateFieldsProps) {
    const currentTemplate = resolveBindingTemplate(config, template);
    const bindings = (Array.isArray(config.bindings) ? config.bindings : []) as DataTransformTemplateBindingItem[];
    let sources: Array<ReturnType<typeof collectSourceFieldOptions>[number] & { root?: true }> = [], error = '';
    try {
        if (component && source) {
            const root = bindingSourceRoot(component, source, { ...transform, templateBinding: config });
            sources = ['number', 'string', 'boolean'].includes(typeof root)
                ? [{ path: '$', label: '蓝图返回值 ($)', value: root, root: true }] : collectSourceFieldOptions(root);
        }
    }
    catch (reason) { error = reason instanceof Error ? reason.message : '来源字段读取失败'; }
    const update = (patch: DataRecord) => change({ ...config, ...(config.template === undefined ? { template: structuredClone(template) } : {}), ...patch });
    return <section className="screen-request-section"><h3>模板字段绑定</h3>
        <FieldRow label="数据源路径"><CommitTextField label="模板数据源路径" value={config.sourcePath} placeholder="默认使用数据第一条" onValueCommit={sourcePath => update({ sourcePath })} /></FieldRow>
        {!sources.length && <p className="muted">当前来源尚无可匹配字段；已有绑定保持。请检查数据请求后重试。</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="screen-template-actions"><Button size="sm" variant="secondary" onClick={() => {
            update({ bindings: templateBindingRows(currentTemplate, bindings) });
        }}>读取模板槽位</Button><Button size="sm" variant="ghost" disabled={!sources.length || !bindings.length} onClick={() => {
            update({ bindings: bindings.map(item => {
                const name = item.target.split(/[.\[\]]/).filter(Boolean).at(-1)?.toLowerCase();
                const exact = sources.filter(source => source.path.toLowerCase() === name);
                return item.source || exact.length !== 1 ? item : { ...item, source: exact[0].path };
            }) });
        }}>按同名字段匹配</Button><Button size="sm" variant="ghost" onClick={() => update({ bindings: bindings.map(item => ({ ...item, source: '', prefix: '', suffix: '', fallback: '' })) })}>清空匹配</Button></div>
        <TemplateBindings bindings={bindings} sources={sources} change={bindings => update({ bindings })} />
        <details><summary>模板结构</summary><pre className="screen-request-preview">{JSON.stringify(currentTemplate, null, 2)}</pre>
            <Button size="sm" variant="ghost" onClick={() => update({ template: structuredClone(template), bindings: [] })}>使用组件默认模板</Button>
            <Button size="sm" variant="ghost" onClick={() => update({ template: structuredClone(component ? component.option.dataset : template), bindings: [] })}>使用组件当前数据重新建模板</Button></details>
        <FieldRow label="AI 匹配说明"><CommitTextField label="字段匹配说明" multiline value={config.aiPrompt} onValueCommit={aiPrompt => update({ aiPrompt })} /></FieldRow>
    </section>;
}
