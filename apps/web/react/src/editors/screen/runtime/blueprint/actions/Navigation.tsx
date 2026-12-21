import type { DataRecord } from '@w3d/screen-core';
import { navigationActionValues } from '@w3d/screen-core/blueprint';
import { CommitTextField, FieldRow, Select, ValueField } from '@w3d/ui';
import { usePageNavigation } from '../../../controls/navigation/Context';
import { ParameterValue } from '../parameters/Value';
import { RouteParameterFields } from './RouteParameters';

export function NavigationSettings({ config, internal, change, disabled }: { config: DataRecord; internal: boolean; change: (patch: DataRecord) => void; disabled: boolean }) {
    const navigation = usePageNavigation(), values = navigationActionValues(config);
    if (!internal && values.legacy) {
        const targets = [
            { value: '_self', label: '当前窗口' }, { value: '_blank', label: '新窗口' },
            { value: '_parent', label: '父窗口' }, { value: '_top', label: '顶级窗口' }
        ];
        const target = String(config.target || '_self');
        if (!targets.some(item => item.value === target)) targets.push({ value: target, label: target + ' · 当前配置' });
        return <section className="blueprint-fields" aria-label="URL导航配置">
            <FieldRow label="目标URL">
                <CommitTextField label="目标URL" value={config.url} disabled={disabled} onValueCommit={url => change({ url })} />
            </FieldRow>
            <FieldRow label="打开方式">
                <Select label="打开方式" value={target} options={targets} disabled={disabled} onValueChange={target => change({ target })} />
            </FieldRow>
            <FieldRow label="延迟跳转">
                <ValueField definition={{ label: '延迟跳转', kind: 'number', min: 0, max: 5000, step: 1, unit: 'ms' }} value={config.delay ?? 0} disabled={disabled} onValueCommit={delay => change({ delay })} />
            </FieldRow>
        </section>;
    }
    const pages = navigation?.project.pages || [], target = String(config.pageUid || config.pageId || '');
    const page = pages.find(item => item.pageUid === target || item.id === target), selected = page?.pageUid || target;
    const pageOptions = pages.map(item => ({ value: item.pageUid, label: item.pageName }));
    if (selected && !pageOptions.some(item => item.value === selected)) pageOptions.push({ value: selected, label: selected + ' · 当前引用，未在页面清单中找到' });
    const sourceType = String(config.urlSourceType || 'static');
    return <section className="blueprint-fields" aria-label="跳转动作配置">
        {internal ? <FieldRow label="目标页面"><Select label="目标页面" options={pageOptions} value={selected} placeholder="选择当前工程页面" disabled={disabled} onValueChange={pageUid => change({ pageUid, pageId: '' })} /></FieldRow> :
            <ParameterValue config={{ sourceType, sourceValue: sourceType === 'static' ? values.externalUrl : config.urlSourceValue ?? '' }} defaultType="static" defaultValue="" prefix="跳转URL" multiple={false} transforms={false} disabled={disabled} labels={{ sourceTypeLabel: 'URL 来源', staticValueLabel: '跳转 URL', staticValuePlaceholder: 'https://example.com/path' }} change={patch => {
                const type = String(patch.sourceType ?? sourceType), value = patch.sourceValue ?? '';
                change({ urlSourceType: type, urlSourceValue: type === 'static' ? '' : value, ...(type === 'static' ? { externalUrl: value } : {}) });
            }} />}
        <FieldRow label="打开方式"><Select label="打开方式" value={values.openMode} options={[{ value: 'self', label: '当前窗口' }, { value: 'newTab', label: '新标签页' }, { value: 'newWindow', label: '新窗口' }, { value: 'parent', label: '父窗口' }, { value: 'top', label: '顶级窗口' }]} disabled={disabled} onValueChange={openMode => change({ openMode })} /></FieldRow>
        <RouteParameterFields config={config} page={page} change={change} disabled={disabled} external={!internal} />
        <FieldRow label="延迟单位"><Select label="延迟单位" value={values.delayUnit} options={[{ value: 's', label: '秒' }, { value: 'ms', label: '毫秒' }]} disabled={disabled} onValueChange={delayUnit => change({ delayUnit, delay: delayUnit === 'ms' ? values.delayMs : values.delayMs / 1000 })} /></FieldRow>
        <FieldRow label="跳转延迟"><ValueField definition={{ label: '跳转延迟', kind: 'number', min: 0, max: values.delayUnit === 'ms' ? 10000 : 10, step: values.delayUnit === 'ms' ? 1 : 0.1, unit: values.delayUnit }} value={config.delay ?? 0} disabled={disabled} onValueCommit={delay => change({ delay })} /></FieldRow>
        <FieldRow label="跳转前确认"><ValueField definition={{ label: '跳转前确认', kind: 'boolean' }} value={config.showConfirm ?? false} disabled={disabled} onValueCommit={showConfirm => change({ showConfirm })} /></FieldRow>
        {config.showConfirm === true && <FieldRow label="确认文案"><CommitTextField label="确认文案" value={config.confirmMessage} disabled={disabled} onValueCommit={confirmMessage => change({ confirmMessage })} /></FieldRow>}
    </section>;
}
