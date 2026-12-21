import { useState } from 'react';
import { findComponentById, record, type ScreenSession } from '@w3d/screen-core';
import { Button, FieldRow, NumericField, PanelHeader, Select } from '@w3d/ui';
import { copyBaseOverride, setResolutionOverride, type ResolutionProfile } from './model';

export function ResolutionOverride({ session, profile, componentId, disabled, positionLocked, layoutManaged }: { session: ScreenSession; profile: ResolutionProfile; componentId: string; disabled: boolean; positionLocked: boolean; layoutManaged?: boolean }) {
    const [error, setError] = useState('');
    const component = findComponentById(session.getSnapshot().document, componentId)!;
    const override = record(record(profile.componentOverrides)[componentId]);
    const run = (action: () => unknown) => { try { action(); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '覆写失败'); } };
    return <section aria-label="当前档案组件覆写"><PanelHeader title={'档案覆写 · ' + profile.name} />
        <div className="inspector-section">
            {!layoutManaged && <><div className="screen-profile-actions"><Button size="sm" disabled={disabled || positionLocked} onClick={() => run(() => copyBaseOverride(session, profile.key, componentId))}>复制母版</Button>
                <Button size="sm" disabled={disabled || positionLocked} onClick={() => run(() => setResolutionOverride(session, profile.key, componentId, null))}>清除覆写</Button></div>
            <div className="screen-property-pair">
                {([['w', '宽度'], ['h', '高度'], ['y', '位置 Y'], ['x', '位置 X']] as const).map(([key, label]) => <FieldRow key={key} label={label}>
                    <NumericField aria-label={'档案覆写' + label} value={typeof override[key] === 'number' ? override[key] : null} nullable placeholder={'母版 ' + component.attr[key]} min={key === 'w' || key === 'h' ? 1 : undefined} unit="px" disabled={disabled || positionLocked && (key === 'x' || key === 'y')}
                        onValueCommit={value => run(() => setResolutionOverride(session, profile.key, componentId, { [key]: value }))} />
                </FieldRow>)}
            </div></>}
            <FieldRow label="显隐"><Select label="档案覆写显隐" disabled={disabled} value={override.hide === true ? 'hide' : override.hide === false ? 'show' : 'inherit'} options={[{ value: 'inherit', label: '跟随母版' }, { value: 'show', label: '显示' }, { value: 'hide', label: '隐藏' }]}
                onValueChange={value => run(() => setResolutionOverride(session, profile.key, componentId, { hide: value === 'inherit' ? null : value === 'hide' }))} /></FieldRow>
            <p className="muted">{layoutManaged ? '定位和尺寸规则跨档案共享。' : '留空继承母版。坐标和尺寸沿用档案原始单位，画布按组件响应式约束预览。其它组件配置跨档案共享。'}</p>
            {error && <p className="form-error" role="alert">{error}</p>}
        </div>
    </section>;
}
