import { record, type DataRecord } from '@w3d/screen-core';
import { ANIMATION_SPEED_OPTIONS, ANIMATION_TYPE_OPTIONS, DISPLAY_EFFECT_OPTIONS } from '@w3d/screen-core/blueprint';
import { FieldRow, ValueField } from '@w3d/ui';

export function DisplaySettings({ config, change, disabled }: { config: DataRecord; change: (patch: DataRecord) => void; disabled: boolean }) {
    const animation = record(config.animation), edit = (patch: DataRecord) => change({ animation: { ...animation, ...patch } });
    const types = [...ANIMATION_TYPE_OPTIONS, { value: 'slideIn', label: '滑入（兼容）' }];
    if (animation.type && !types.some(item => item.value === animation.type)) types.push({ value: String(animation.type), label: String(animation.type) + ' · 当前配置' });
    return <section className="blueprint-fields" aria-label="显隐动作配置">
        <FieldRow label="启用过渡动画"><ValueField definition={{ label: '启用过渡动画', kind: 'boolean' }} value={animation.enabled === true} disabled={disabled} onValueCommit={enabled => edit({ enabled })} /></FieldRow>
        {animation.enabled === true && <>
            <FieldRow label="过渡动画"><ValueField definition={{ label: '过渡动画', kind: 'select', options: types }} value={animation.type ?? 'fadeIn'} disabled={disabled} onValueCommit={type => edit({ type })} /></FieldRow>
            <FieldRow label="动画速度"><ValueField definition={{ label: '动画速度', kind: 'select', options: ANIMATION_SPEED_OPTIONS }} value={animation.speed ?? 'normal'} disabled={disabled} onValueCommit={speed => edit({ speed })} /></FieldRow>
            {(['duration', 'delay'] as const).map(name => <FieldRow label={name === 'duration' ? '动画时长' : '动画延迟'} key={name}><ValueField definition={{ label: name === 'duration' ? '动画时长' : '动画延迟', kind: 'number', min: 0, max: 10, step: 0.1, unit: 's' }} value={animation[name] ?? (name === 'duration' ? 0.5 : 0)} disabled={disabled} onValueCommit={value => edit({ [name]: value })} /></FieldRow>)}
        </>}
        <FieldRow label="显示效果"><ValueField definition={{ label: '显示效果', kind: 'select', options: DISPLAY_EFFECT_OPTIONS }} value={config.effect ?? 'normal'} disabled={disabled} onValueCommit={effect => change({ effect })} /></FieldRow>
        <FieldRow label="目标不透明度"><ValueField definition={{ label: '目标不透明度', kind: 'number', min: 0, max: 1, step: 0.1 }} value={config.opacity ?? 1} disabled={disabled} onValueCommit={opacity => change({ opacity })} /></FieldRow>
        <p className="muted">匀速使用自定义时长，慢速、正常、快速使用预设时长。显示效果持续到下一次显隐动作，离开预览后释放。</p>
    </section>;
}
