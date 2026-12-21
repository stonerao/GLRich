import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { asRecord, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import type { CameraAssets } from '../../camera/Styles.js';
import { ResourcePicker, type AssetPickerRequest } from '../../ResourcePicker.js';
import { TrafficCoordinateEditor } from '../coordinates/Editor.js';
import { rounded } from '../coordinates/data.js';
import { DeviceFields } from './Fields.js';
import { changeDevices, deviceRows, deviceTypes, newDevice, trafficTarget, updateDevice, xyzDevicePatch, type DevicePatch } from './data.js';

interface Props { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; assets?: CameraAssets }
interface Pick { deviceId: string; xyz?: number[] }

export function TrafficDeviceEditor(props: Props) {
    return <DeviceManager key={props.component.id} {...props} />;
}

function DeviceManager({ component, session, runtime, assets }: Props) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const current = snapshot.document.components.find(item => item.id === component.id);
    const rows = deviceRows(current?.config || {});
    const [open, setOpen] = useState(false);
    const [view, setView] = useState('grid');
    const [error, setError] = useState('');
    const [pick, setPick] = useState<Pick | null>(null);
    const [picker, setPicker] = useState<{ deviceId: string; request: AssetPickerRequest } | null>(null);
    const cancel = useRef<(() => void) | null>(null);
    const selected = snapshot.trafficSelection?.componentId === component.id ? snapshot.trafficSelection.deviceId : null;
    const device = rows.find(row => row.id === selected) || rows[0];
    const selectedExists = rows.some(row => row.id === selected);
    const firstId = rows[0]?.id;
    const setSelected = (deviceId: string) => session.selectTrafficDevice(component.id, deviceId);
    const pickDevice = rows.find(row => row.id === pick?.deviceId);
    const disabled = !current || current.locked;
    useEffect(() => {
        if (open && !selectedExists && firstId) session.selectTrafficDevice(component.id, firstId);
    }, [open, selectedExists, firstId, session, component.id]);
    const stopPick = () => {
        cancel.current?.(); cancel.current = null; setPick(null);
    };
    useEffect(() => {
        stopPick();
        return () => { cancel.current?.(); cancel.current = null; };
    }, [runtime, disabled]);
    useEffect(() => {
        if (pick && !pickDevice) stopPick();
    }, [pick, pickDevice]);
    useEffect(() => {
        if (!pick || pick.xyz) return;
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); stopPick(); } };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [pick]);
    const attempt = (operation: () => void): boolean => {
        try { operation(); setError(''); return true; }
        catch (reason) { setError(reason instanceof Error ? reason.message : '设备更新失败'); return false; }
    };
    const commit = (deviceId: string, patch: DevicePatch) => attempt(() => updateDevice(session, component.id, deviceId, patch));
    const add = () => attempt(() => {
        const next = newDevice(deviceRows(trafficTarget(session, component.id).config));
        changeDevices(session, component.id, items => [...items, next]);
        setSelected(next.id); setOpen(true);
    });
    const remove = () => {
        if (!device) return;
        attempt(() => {
            changeDevices(session, component.id, items => items.filter(item => asRecord(item).id !== device.id));
            stopPick();
            const first = deviceRows(trafficTarget(session, component.id).config)[0];
            if (first) setSelected(first.id);
        });
    };
    const startPick = (deviceId: string) => attempt(() => {
        stopPick();
        const target = trafficTarget(session, component.id);
        if (!deviceRows(target.config).some(row => row.id === deviceId)) throw new Error('设备已移除');
        if (!runtime) throw new Error('场景尚未就绪');
        let active = true;
        const release = runtime.pickPoint(xyz => {
            if (!active) return;
            cancel.current?.(); cancel.current = null;
            setPick({ deviceId, xyz: xyz.map(value => rounded(value)) });
        }, ['ModelLoader', 'GaussianSplatLoader']);
        cancel.current = () => { active = false; release(); };
        setPick({ deviceId });
    });
    const close = () => { stopPick(); setPicker(null); setOpen(false); };
    return <section className="w3dr-traffic-device-launch" aria-label="路侧设备配置">
        <p>设备 {rows.length} 个</p>
        <div className="w3dr-device-actions"><Button onClick={() => { if (device) setSelected(device.id); setOpen(true); }}>管理设备</Button><Button disabled={disabled} onClick={add}>快速新增</Button></div>
        {error && !open && <p role="alert" className="w3dr-error">{error}</p>}
        <Dialog open={open && Boolean(current) && !pick && !picker} onOpenChange={value => { if (!value) close(); }}><DialogContent title="路侧设备管理" className="w3dr-traffic-device-dialog">
            {error && <p role="alert" className="w3dr-error">{error}</p>}
            <div className="w3dr-traffic-device-layout">
                <aside className="w3dr-traffic-device-side">
                    <div className="w3dr-device-actions"><Button size="sm" aria-pressed={view === 'list'} onClick={() => setView('list')}>列表</Button><Button size="sm" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>网格</Button><Button size="sm" disabled={disabled} onClick={add}>新增设备</Button><Button size="sm" disabled={disabled || !device} onClick={remove}>删除设备</Button></div>
                    <div className={'w3dr-traffic-device-list is-' + view} aria-label="设备列表">{rows.map(row => <Button key={row.id} className="w3dr-traffic-device-card" aria-pressed={device?.id === row.id} onClick={() => { setSelected(row.id); setError(''); }}>
                        <strong>{String(row.name || row.id)}</strong><span>{deviceTypes.find(type => type.value === row.type)?.label || String(row.type || '')}</span><small title={String(row.resourceUrl || '')}>{String(row.resourceUrl || '未设置资源')}</small>
                    </Button>)}</div>
                    {!rows.length && <p>暂无设备，可新增设备。</p>}
                </aside>
                <main className="w3dr-traffic-device-main">
                    {device ? <DeviceFields key={device.id} device={device} rows={rows} geoMode={asRecord(current?.config.coordinateSystem).mode === 'geo'} disabled={disabled} commit={patch => commit(device.id, patch)} canPick={Boolean(runtime)} pick={() => startPick(device.id)} openResource={() => setPicker({ deviceId: device.id, request: { componentId: component.id, field: 'resourceUrl', label: '设备资源', category: device.resourceType === 'image' ? 'image' : 'model', currentValue: String(device.resourceUrl || '') } })} /> : <p>选择或新增设备后编辑属性。</p>}
                    {current && <details><summary>坐标拟合</summary><TrafficCoordinateEditor component={current} session={session} /></details>}
                </main>
            </div>
            <div className="w3dr-dialog-actions"><Button onClick={close}>关闭设备管理</Button></div>
        </DialogContent></Dialog>
        {pick && !pick.xyz && <div className="w3dr-traffic-picking" role="status"><span>为 {String(pickDevice?.name || pick.deviceId)} 拾取模型表面坐标</span><Button onClick={stopPick}>退出拾取</Button><span>Esc 退出</span></div>}
        {pick?.xyz && <Dialog open onOpenChange={value => { if (!value) startPick(pick.deviceId); }}><DialogContent title="确认设备坐标" description={String(pickDevice?.name || pick.deviceId) + ' · ' + pick.deviceId + ' · ' + String(pickDevice?.type || '')}>
            <p>{pick.xyz.map((value, axis) => ['X', 'Y', 'Z'][axis] + ' ' + value.toFixed(4)).join(' / ')}</p>
            {error && <p role="alert" className="w3dr-error">{error}</p>}
            <div className="w3dr-dialog-actions"><Button onClick={() => startPick(pick.deviceId)}>取消并继续拾取</Button><Button variant="primary" disabled={disabled} onClick={() => {
                if (commit(pick.deviceId, (_, target) => xyzDevicePatch(target.config.coordinateSystem, pick.xyz!))) { setSelected(pick.deviceId); stopPick(); }
            }}>确认坐标</Button></div>
        </DialogContent></Dialog>}
        {picker && <ResourcePicker request={picker.request} projectId={assets?.projectId || ''} host={assets?.host} assetUrlResolver={assets?.assetUrlResolver} onClose={() => setPicker(null)} onConfirm={asset => {
            updateDevice(session, component.id, picker.deviceId, () => ({ resourceUrl: asset.url }));
            setPicker(null); setError('');
        }} />}
    </section>;
}
