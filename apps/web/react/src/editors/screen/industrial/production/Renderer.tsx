import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Input, Select } from '@w3d/ui';
import type { ScreenRendererProps } from '../../types';
import { AnalysisFrame } from '../../charts/analysis/Frame';
import { clockLabel } from './model';
import { useProduction } from './useProduction';
import { ProductionDetails } from './Details';
import './style.css';

const displays = [{ key: 'cargo', label: '物料' }, { key: 'arrows', label: '方向箭头' }, { key: 'names', label: '名称' }];
export function ProductionRenderer(props: ScreenRendererProps) {
    const model = useProduction(props), { option, selected, status, catalog, interactive } = model;
    const [seekValue, setSeekValue] = useState(0), dragging = useRef(false), seeking = useRef(false), seekVersion = useRef(0), currentStatus = useRef(status), [linkRef, setLinkRef] = useState(''), [cargoSlot, setCargoSlot] = useState<number | null>(null);
    const selectionSource = useRef<{ sceneId: string | undefined; fingerprint: string; instance: unknown; featureRef: string } | null>(null);
    currentStatus.current = status;
    const link = catalog?.links.find(item => item.id === linkRef);
    useEffect(() => { if (!dragging.current && !seeking.current) setSeekValue(status?.time || 0); }, [status?.time]);
    useEffect(() => {
        dragging.current = false; seeking.current = false; seekVersion.current++; setSeekValue(currentStatus.current?.time || 0);
        if (!selected) return;
        const next = { sceneId: model.scene.target?.id, fingerprint: model.sceneFingerprint, instance: model.sceneInstance, featureRef: selected.featureRef }, previous = selectionSource.current;
        if (!previous || previous.sceneId !== next.sceneId || previous.fingerprint !== next.fingerprint || previous.instance !== next.instance || previous.featureRef !== next.featureRef) { setLinkRef(''); setCargoSlot(null); }
        selectionSource.current = next;
    }, [model.scene.target?.id, model.sceneFingerprint, model.sceneInstance, selected?.featureRef]);
    useEffect(() => { setCargoSlot(null); }, [linkRef]);
    useEffect(() => {
        if (!catalog || !selected || !linkRef) return;
        const current = catalog.links.find(item => item.id === linkRef);
        if (!current) { setLinkRef(''); setCargoSlot(null); }
        else if (cargoSlot !== null && (cargoSlot < 0 || cargoSlot >= (current.cargoCount || 0))) setCargoSlot(null);
    }, [catalog, selected?.featureRef, linkRef, cargoSlot]);
    const seek = async (seconds: number) => { dragging.current = false; seeking.current = true; const version = ++seekVersion.current; try { await model.run({ action: 'seek', seconds }); } finally { if (version === seekVersion.current) { seeking.current = false; if (!dragging.current) setSeekValue(model.getStatus()?.time || 0); } } };
    const cancelSeek = () => { dragging.current = false; setSeekValue(model.getStatus()?.time || 0); };
    const selectCargo = async () => { if (await model.run({ action: 'selectCargo', linkId: linkRef, slot: cargoSlot }) && option.showDetails) await model.run({ action: 'setDetailsExpanded', expanded: true }); };
    return <div className="screen-production-control" data-runtime-control={!props.editing || props.interacting || undefined}><AnalysisFrame option={option} subtitle={selected?.name} toolbar={<><Button size="sm" disabled={!model.canInteract || model.busy} onClick={() => { void model.refresh(); }}>刷新</Button>{model.sources.length > 1 && <Select label="生产实例" value={option.featureRef ? JSON.stringify(option.featureRef) : 'choose'} disabled={!model.canInteract || model.busy} options={[{ value: 'choose', label: '请选择明确实例', disabled: true }, ...model.sources.map(source => ({ value: JSON.stringify(source.featureRef), label: source.name + ' · ' + source.featureRef }))]} onValueChange={value => model.selectSource(JSON.parse(value))} />}</>}>
        {(model.error || model.message) && <p className="production-message" role="status">{model.error || model.message}</p>}
        {option.dataMode === 'sample' ? <div className="production-empty">示例控制界面 · 进入演示 → 播放 / 暂停 → 选择章节与物料 → 退出演示</div> : selected && <>
            <div className="production-actions">{!status?.active && <Button size="sm" disabled={!interactive} onClick={() => { void model.run({ action: 'enter' }); }}>进入生产演示</Button>}<Button size="sm" disabled={!interactive} onClick={() => { void model.run({ action: status?.playing ? 'pause' : 'play' }); }}>{status?.playing ? '暂停' : '播放'}</Button><Button size="sm" disabled={!interactive || !status?.active} onClick={() => { void model.run({ action: 'exit' }); }}>退出并恢复运行</Button></div>
            <div className="production-time"><span>{clockLabel(status?.time)}</span><Input type="range" aria-label="生产时间" min={0} max={status?.duration || 0} step={0.1} value={seekValue} disabled={!interactive} onPointerDown={() => { dragging.current = true; }} onChange={event => { dragging.current = true; setSeekValue(Number(event.currentTarget.value)); }} onPointerUp={event => { if (dragging.current) void seek(Number(event.currentTarget.value)); }} onKeyUp={event => { if (dragging.current) void seek(Number(event.currentTarget.value)); }} onBlur={event => { if (dragging.current) void seek(Number(event.currentTarget.value)); }} onPointerCancel={cancelSeek} /><span>{clockLabel(status?.duration)}</span></div>
            <div className="production-actions"><Button size="sm" variant={status?.mode === 'overview' ? 'secondary' : 'ghost'} aria-pressed={status?.mode === 'overview'} disabled={!interactive} onClick={() => { void model.run({ action: 'setMode', mode: 'overview' }); }}>运输总览</Button><Button size="sm" variant={status?.mode === 'story' ? 'secondary' : 'ghost'} aria-pressed={status?.mode === 'story'} disabled={!interactive} onClick={() => { void model.run({ action: 'setMode', mode: 'story' }); }}>工序讲解</Button><Button size="sm" disabled={!interactive} onClick={() => { void model.run({ action: 'stepStage', direction: -1 }); }}>上一章</Button><Button size="sm" disabled={!interactive} onClick={() => { void model.run({ action: 'stepStage', direction: 1 }); }}>下一章</Button></div>
            <nav className="production-chapters" aria-label="生产章节">{catalog?.stages.map((stage, index) => <Button key={stage.id} size="sm" variant={status?.index === index ? 'secondary' : 'ghost'} aria-pressed={status?.index === index} disabled={!interactive} onClick={() => { void model.run({ action: 'selectStage', index }); }}>{stage.title}</Button>)}</nav>
            {option.showDetails && status && <ProductionDetails status={status} chapterCount={catalog?.stages.length || 0} interactive={interactive} toggle={expanded => { void model.run({ action: 'setDetailsExpanded', expanded }); }} business={() => { void model.openProcessDetail(); }} />}
            {option.showBranches && <section aria-label="生产支路"><h4>支路</h4><div className="production-actions">{catalog?.branches.map(branch => <label key={branch.id} title={branch.description}><Checkbox checked={status?.flags?.[branch.id] !== false} disabled={!interactive} onCheckedChange={checked => { void model.run({ action: 'setBranch', key: branch.id, enabled: checked === true }); }} />{branch.label}</label>)}</div></section>}
            <section aria-label="生产显示内容"><h4>显示内容</h4><div className="production-actions">{displays.map(item => <label key={item.key}><Checkbox checked={status?.display?.[item.key] !== false} disabled={!interactive} onCheckedChange={checked => { void model.run({ action: 'setDisplay', key: item.key, enabled: checked === true }); }} />{item.label}</label>)}</div></section>
            {option.showCargo && <section aria-label="物料与跟随"><h4>物料与跟随</h4><div className="production-actions"><Select label="物料线路" value={linkRef || 'choose'} disabled={!interactive || !status?.active} options={[{ value: 'choose', label: '请选择真实线路', disabled: true }, ...(catalog?.links || []).map(link => ({ value: link.id, label: `${catalog?.materials[link.materialId]?.name || link.materialId} · ${link.from} → ${link.to}` }))]} onValueChange={setLinkRef} /><Select label="物料实例" value={cargoSlot === null ? 'line' : String(cargoSlot)} disabled={!interactive || !link} options={[{ value: 'line', label: '整条线路' }, ...Array.from({ length: link?.cargoCount || 0 }, (_, index) => ({ value: String(index), label: '物料 ' + (index + 1) }))]} onValueChange={value => setCargoSlot(value === 'line' ? null : Number(value))} /><Button size="sm" disabled={!interactive || !link} onClick={() => { void selectCargo(); }}>选择物料</Button></div>{status?.selection && <p>{status.selection.material.name} · {status.selection.from} → {status.selection.to}{status.selection.cargo ? ` · 物料 ${status.selection.slot}` : ''}</p>}{status?.followNotice && <p role="status">{status.followNotice}</p>}<div className="production-actions"><Button size="sm" disabled={!interactive || !status?.selection || status.display?.cargo === false} onClick={() => { void model.run({ action: status?.following ? 'exitFollow' : 'followCargo' }); }}>{status?.following ? '退出跟随' : '跟随所选物料'}</Button><Button size="sm" disabled={!interactive || !status?.selection} onClick={() => { void model.run({ action: 'clearSelection' }); }}>取消选择</Button></div></section>}
        </>}
    </AnalysisFrame></div>;
}
