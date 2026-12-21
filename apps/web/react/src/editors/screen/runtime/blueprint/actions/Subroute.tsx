import type { DataRecord } from '@w3d/screen-core';
import { FieldRow, Select } from '@w3d/ui';
import { usePageNavigation } from '../../../controls/navigation/Context';
import { availableSubroutes } from '../../../subroutes/model';
import { RouteParameterFields } from './RouteParameters';

export function SubrouteSettings({ config, change, disabled }: {
    config: DataRecord; change: (patch: DataRecord) => void; disabled: boolean;
}) {
    const navigation = usePageNavigation();
    const pages = navigation ? availableSubroutes(navigation.project.pages || [], navigation.pageUid) : [];
    const value = typeof config.pageUid === 'string' ? config.pageUid : '';
    const options = pages.map(page => ({ value: page.pageUid, label: page.pageName }));
    if (value && !options.some(page => page.value === value)) options.push({ value, label: '目标子页面不可用' });
    return <>
        <FieldRow label="目标子路由"><Select label="目标子路由" value={value} options={options}
            placeholder="选择目标子页面" disabled={disabled || !pages.length} onValueChange={pageUid => change({ pageUid })} /></FieldRow>
        {!pages.length && <p className="muted">请先在「页面」面板创建子路由。</p>}
        <RouteParameterFields config={config} page={pages.find(page => page.pageUid === value)} change={change} disabled={disabled} />
    </>;
}
