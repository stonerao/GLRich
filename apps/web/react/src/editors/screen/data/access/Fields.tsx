import { useState } from 'react';
import { locateComponents, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { fetchAccesses, type AccessParameter } from '../../../../api/data-access';
import { ParametersEditor } from '../../../../features/data/access/parameters/Editor';
import { AccessParameters } from './Parameters';
import { usePageControlContext } from '../provider';
import { useResource } from '../../../../features/data/useResource';
import { AccessPicker } from './Picker';
import { AccessBlueprintFields } from './BlueprintFields';
import { accessSubtitle, accessType, accessTypes, selectAccess, updateAccessParameters } from './model';
import '../../../../features/data/access/styles.css';

export function AccessFields({ request, change, component }: { request: DataRecord; change: (patch: DataRecord) => void; component?: ScreenComponent }) {
    const [picker, setPicker] = useState(false), token = readToken();
    const list = useResource(token, signal => fetchAccesses(undefined, signal), picker);
    const code = String(record(request.dataAccessConfig).accessCode || request.requestDataAccessCode || '');
    return <>
        <Button variant="secondary" onClick={() => setPicker(true)}>{String(record(request.dataAccessConfig).accessName || code || '选择接入')}</Button>
        {code && <Button variant="ghost" onClick={() => change(selectAccess(request))}>清空接入</Button>}
        {picker && <AccessPicker items={(list.data || []).filter(item => item.status === 1)} selected={code} type="all" loading={list.loading} error={list.error} reload={list.reload}
            choose={source => { if (readToken() === token) change(selectAccess(request, source)); setPicker(false); }} close={() => setPicker(false)} />}
        <AccessParameterFields request={request} component={component} change={change} showBlueprint={false} />
    </>;
}

export function AccessParameterFields({ request, change, component, showBlueprint = true }: {
    request: DataRecord; change: (patch: DataRecord) => void; component?: ScreenComponent; showBlueprint?: boolean;
}) {
    const access = record(request.dataAccessConfig), code = String(access.accessCode || request.requestDataAccessCode || '');
    const context = usePageControlContext(), [editing, setEditing] = useState(false);
    const parameters = (Array.isArray(access.inputParams) ? access.inputParams : []) as AccessParameter[];
    const componentOptions = context ? locateComponents(context.document).filter(item => item.component.id !== component?.id && !item.component.isGroup && !item.component.isContainer && ['selectValue', 'currentValue', 'selectedValue', 'value', 'label', 'dataset'].some(key => Object.hasOwn(item.component.option, key))).map(({ component }) => ({ value: component.id, label: String(component.chartConfig?.title || component.key || component.id) + ' · ' + component.id })) : [];
    return <>
        {code && <section className="screen-request-section"><p className="muted">{accessTypes.find(type => type.value === accessType(access))?.label} · {accessSubtitle(access)}</p>
            {showBlueprint && <AccessBlueprintFields code={code} access={access} selection={access.blueprintOutput}
                change={blueprintOutput => change({ dataAccessConfig: { ...access, blueprintOutput } })} />}
            <AccessParameters key={code} config={access} component={component} componentOptions={componentOptions}
                change={dataAccessConfig => change({ dataAccessConfig })} editParameters={() => setEditing(true)} />
        </section>}
        {editing && <Dialog open onOpenChange={setEditing}><DialogContent title="组件接入参数" description="这里的参数设置仅用于当前数据源。" className="screen-request-dialog"><div className="screen-request-body"><ParametersEditor asList sections parameters={parameters} change={next => change({ dataAccessConfig: updateAccessParameters(access, parameters, next) })} /></div><div className="screen-request-actions"><Button onClick={() => setEditing(false)}>返回请求配置</Button></div></DialogContent></Dialog>}
    </>;
}
