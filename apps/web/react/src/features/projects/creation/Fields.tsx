import { Button, FormField, Input, Select, Switch, Textarea } from '@w3d/ui';
import { projectPresets, type ProjectCreateDraft } from './model';
import './style.css';

const scaleOptions = [
    { value: 'fit', label: '适应' }, { value: 'cover', label: '铺满裁剪' }, { value: 'full', label: '拉伸铺满' },
    { value: 'scrollY', label: '纵向滚动' }, { value: 'scrollX', label: '横向滚动' }, { value: 'none', label: '原始尺寸' }
];

export function ProjectCreateFields({ draft, disabled, change }: { draft: ProjectCreateDraft; disabled: boolean; change: (values: Partial<ProjectCreateDraft>) => void }) {
    const edit = (key: string, patch: Partial<ProjectCreateDraft['profiles'][number]>) => change({ profiles: draft.profiles.map(profile => profile.key === key ? { ...profile, ...patch } : profile) });
    const remove = (key: string) => change({ profiles: draft.profiles.filter(profile => profile.key !== key) });
    const addProfile = () => change({ profiles: [...draft.profiles, { key: crypto.randomUUID(), name: `${draft.width} × ${draft.height}`,
        width: draft.width, height: draft.height, previewScaleType: 'fit', componentOverrides: {} }] });
    return <>
        <FormField label="项目编码">{props => <Input {...props} value={draft.projectCode} maxLength={50} disabled={disabled}
            onChange={event => change({ projectCode: event.target.value })} />}</FormField>
        <FormField label="项目描述">{props => <Textarea {...props} value={draft.description} maxLength={500} rows={2} disabled={disabled}
            onChange={event => change({ description: event.target.value })} />}</FormField>
        <fieldset className="project-create-section"><legend>母版尺寸（像素）</legend>
            <div className="project-create-size">{(['width', 'height'] as const).map(axis => <FormField key={axis} label={axis === 'width' ? '母版宽度' : '母版高度'}>{props => (
                <Input {...props} type="number" min={axis === 'width' ? 800 : 600} step={1} required value={draft[axis]} disabled={disabled}
                    onChange={event => change({ [axis]: event.target.value })} />
            )}</FormField>)}</div>
        </fieldset>
        <FormField label="自动创建首页">{props => <Switch id={props.id} checked={draft.createDefaultPage} disabled={disabled}
            onCheckedChange={createDefaultPage => change({ createDefaultPage })} />}</FormField>
        <FormField label="响应式模板">{props => <Switch id={props.id} checked={draft.responsiveEnabled} disabled={disabled}
            onCheckedChange={responsiveEnabled => change({ responsiveEnabled, profiles: responsiveEnabled && !draft.profiles.length ? projectPresets.slice(0, 2) : draft.profiles })} />}</FormField>
        {draft.responsiveEnabled && <fieldset className="project-create-section"><legend>分辨率档案</legend>
            <p className="muted">新页面默认继承这些档案。</p>
            <div className="project-create-presets">{projectPresets.map(preset => {
                const active = draft.profiles.some(profile => profile.key === preset.key);
                return <Button key={preset.key} type="button" size="sm" variant={active ? 'secondary' : 'outline'} aria-pressed={active} disabled={disabled}
                    onClick={() => active ? remove(preset.key) : change({ profiles: [...draft.profiles, preset] })}>{preset.name}</Button>;
            })}<Button type="button" size="sm" disabled={disabled} onClick={addProfile}>添加自定义档案</Button></div>
            {draft.profiles.map((profile, index) => <div key={profile.key} className="project-create-profile">
                <FormField label={`档案 ${index + 1} 名称`}>{props => <Input {...props} value={profile.name} disabled={disabled}
                    onChange={event => edit(profile.key, { name: event.target.value })} />}</FormField>
                {(['width', 'height'] as const).map(axis => <FormField key={axis} label={`档案 ${index + 1} ${axis === 'width' ? '宽度' : '高度'}`}>{props => (
                    <Input {...props} type="number" min={1} step={1} required value={profile[axis]} disabled={disabled}
                        onChange={event => edit(profile.key, { [axis]: event.target.value })} />
                )}</FormField>)}
                <FormField label={`档案 ${index + 1} 展示方式`}>{props => <Select {...props} label={`档案 ${index + 1} 展示方式`} value={profile.previewScaleType} options={scaleOptions}
                    disabled={disabled} onValueChange={previewScaleType => edit(profile.key, { previewScaleType })} />}</FormField>
                <Button type="button" size="sm" variant="ghost" disabled={disabled} aria-label={`移除档案 ${index + 1}`} onClick={() => remove(profile.key)}>移除</Button>
            </div>)}
        </fieldset>}
    </>;
}
