import { useState } from 'react';
import { Button, SearchSelect, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { fetchModelSchemas, type ModelSource } from '../../../api/models';
import { useResource } from '../useResource';
import { sourceKey, type ModelDraft } from './draft';

export function useModelSchema(model: ModelDraft, source: ModelSource | undefined, actor: { id: string } | null | undefined, readOnly?: boolean) {
    const type = (source?.datasourceType || model.datasourceType || '').toUpperCase(), kind = (source?.sourceType || model.sourceType || '').toLowerCase();
    const visible = !readOnly && kind === 'db' && ['POSTGRESQL', 'KINGBASE', 'OSCAR', 'XUGU'].includes(type);
    const token = readToken(), identity = JSON.stringify([sourceKey(model), actor?.id || '']);
    const [selected, setSelected] = useState({ identity: '', token: '', value: '' }), [, refreshToken] = useState(0);
    const resource = useResource(identity, async signal => {
        const ownedToken = readToken(), result = await fetchModelSchemas(model, signal);
        if (readToken() !== ownedToken) throw Error('登录状态已变化，请重新读取 Schema');
        return { token: ownedToken, schemas: result.schemas };
    }, visible && Boolean(model.datasourceId && actor?.id && token), actor || undefined);
    const stale = Boolean(resource.data && resource.data.token !== token);
    const schema = selected.identity === identity && selected.token === token ? selected.value : '';
    const schemas = !stale ? resource.data?.schemas : undefined;
    const change = (value: string) => {
        if (resource.data?.token !== readToken()) { refreshToken(number => number + 1); return; }
        const next = value === 'all' ? '' : value.slice('schema:'.length);
        if (!next || schemas?.includes(next)) setSelected({ identity, token: readToken(), value: next });
    };
    const reset = () => setSelected({ identity, token: readToken(), value: '' });
    return { visible, schema, schemas, stale, resource, change, reset };
}

export function SchemaFilter({ state, disabled }: { state: ReturnType<typeof useModelSchema>; disabled?: boolean }) {
    if (!state.visible) return null;
    const names = state.schemas || [], options = [{ value: 'all', label: '全部 Schema' }, ...names.map(name => ({ value: 'schema:' + name, label: name }))];
    if (state.schema && !names.includes(state.schema)) options.push({ value: 'schema:' + state.schema, label: state.schema + ' · 当前选择' });
    return <div className="model-schema-filter"><span>Schema</span>
        <SearchSelect label="筛选来源 Schema" value={state.schema ? 'schema:' + state.schema : 'all'} options={options} disabled={disabled || state.resource.loading || Boolean(state.resource.error || state.stale) || state.schemas === null} onValueChange={state.change} />
        {state.resource.loading && <Spinner label="读取 Schema" />}
        {(state.resource.error || state.stale) && <p className="form-error" role="alert">{state.resource.error || '登录状态已变化，请重新读取 Schema'} <Button size="sm" onClick={state.resource.reload}>重试</Button></p>}
        {state.schema && (state.resource.error || state.stale) && <Button size="sm" onClick={state.reset}>显示全部 Schema</Button>}
        {state.schemas === null && <p className="muted">当前连接不提供 Schema 列表。</p>}
    </div>;
}
