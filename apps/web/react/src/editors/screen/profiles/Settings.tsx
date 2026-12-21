import { useState } from 'react';
import { record, type ScreenSession, type ScreenSnapshot } from '@w3d/screen-core';
import { Button, Checkbox, CommitTextField, FieldRow, NumericField, PanelHeader, Select } from '@w3d/ui';
import { addResolutionProfile, editResolutionProfile, profilePresets, resolutionProfiles } from './model';
import './style.css';

const scaleModes = [{ value: 'inherit', label: '跟随母版' }, { value: 'fit', label: '适应' }, { value: 'cover', label: '铺满裁剪' }, { value: 'scrollY', label: '纵向滚动' }, { value: 'scrollX', label: '横向滚动' }, { value: 'full', label: '拉伸铺满' }, { value: 'none', label: '原始尺寸' }];

export function ResolutionSettings({ session, snapshot }: { session: ScreenSession; snapshot: ScreenSnapshot }) {
    const [error, setError] = useState(''), canvas = snapshot.document.editCanvasConfig;
    const run = (action: () => unknown) => { try { action(); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '档案修改失败'); } };
    return <section className="screen-profile-settings" aria-label="多分辨率设置">
        <PanelHeader title="多分辨率" />
        <div className="inspector-section"><FieldRow label="启用多分辨率"><Checkbox aria-label="启用多分辨率" checked={Boolean(canvas.responsiveEnabled)} onCheckedChange={enabled => run(() => session.execute({ label: '切换多分辨率' }, document => {
            document.editCanvasConfig.responsiveEnabled = enabled === true;
            if (enabled === true && !resolutionProfiles(document).length) document.editCanvasConfig.responsiveProfiles = [...(Array.isArray(document.editCanvasConfig.responsiveProfiles) ? document.editCanvasConfig.responsiveProfiles : []), { key: crypto.randomUUID(), name: `${canvas.width} × ${canvas.height}`, width: canvas.width, height: canvas.height, componentOverrides: {} }];
        }))} /></FieldRow>
            {canvas.responsiveEnabled === true && <>
                <p className="muted">运行态按容器宽高比选择档案。底部切换档案后，在图层中选择对象并编辑覆写。</p>
                <div className="screen-profile-actions">{profilePresets.map(preset => <Button key={preset.name} size="sm" onClick={() => run(() => addResolutionProfile(session, preset))}>{preset.name}</Button>)}</div>
                {resolutionProfiles(snapshot.document).map(profile => <section key={profile.key} className="screen-profile-row" aria-label={'分辨率档案 ' + profile.name}>
                    <FieldRow label="名称"><CommitTextField label={'档案名称 ' + profile.name} key={profile.key + profile.name} value={profile.name} onValueCommit={value => run(() => editResolutionProfile(session, profile.key, '重命名分辨率档案', target => { target.name = value; }))} /></FieldRow>
                    {(['width', 'height'] as const).map(key => <FieldRow key={key} label={key === 'width' ? '宽度' : '高度'}><NumericField aria-label={'档案' + (key === 'width' ? '宽度 ' : '高度 ') + profile.name} value={profile[key]} min={1} unit="px" onValueCommit={value => { if (value !== null) run(() => editResolutionProfile(session, profile.key, '修改档案尺寸', target => { target[key] = value; })); }} /></FieldRow>)}
                    <FieldRow label="展示方式"><Select label={'档案展示方式 ' + profile.name} value={String(profile.previewScaleType || 'inherit')} options={scaleModes} onValueChange={value => run(() => editResolutionProfile(session, profile.key, '修改档案展示方式', target => { if (value === 'inherit') delete target.previewScaleType; else target.previewScaleType = value; }))} /></FieldRow>
                    <div className="screen-profile-actions"><span className="muted">覆写 {Object.keys(record(profile.componentOverrides)).length}</span>
                        <Button size="sm" onClick={() => run(() => editResolutionProfile(session, profile.key, '清空档案覆写', target => { target.componentOverrides = {}; }))}>清空覆写</Button>
                        <Button size="sm" variant="danger" onClick={() => run(() => session.execute({ label: '删除分辨率档案' }, document => { document.editCanvasConfig.responsiveProfiles = (document.editCanvasConfig.responsiveProfiles as unknown[]).filter(item => record(item).key !== profile.key); }))}>删除档案</Button>
                    </div>
                </section>)}
                <Button size="sm" block onClick={() => run(() => addResolutionProfile(session))}>添加自定义分辨率</Button>
            </>}
            {error && <p className="form-error" role="alert">{error}</p>}
        </div>
    </section>;
}
