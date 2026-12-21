import { Button, FieldRow, Input, NumericField, Select } from '@w3d/ui';
import { rounded } from '../coordinates/data.js';
import { GeoFields } from './GeoFields.js';
import { deviceNumber, deviceTypes, deviceVector, parentWarning, xyzDevicePatch, type DevicePatch, type TrafficDevice } from './data.js';

function DeviceText({ label, value, disabled, commit }: { label: string; value: unknown; disabled: boolean; commit(value: string): boolean }) {
    const text = String(value ?? '');
    return <FieldRow label={label}><Input key={text} aria-label={label} defaultValue={text} disabled={disabled}
        onBlur={event => { if (event.target.value !== text) commit(event.target.value); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></FieldRow>;
}

export function DeviceFields({ device, rows, geoMode, disabled, commit, openResource, pick, canPick }: {
    device: TrafficDevice; rows: TrafficDevice[]; geoMode: boolean; disabled: boolean; commit(patch: DevicePatch): boolean;
    openResource(): void; pick(): void; canPick: boolean;
}) {
    const warning = parentWarning(device, rows);
    const parent = rows.find(row => row.id === device.parentId);
    const xyz = deviceVector(device.xyz), rotation = deviceVector(device.rotation);
    return <div className="w3dr-traffic-device-fields">
        <FieldRow label="设备 ID"><Input aria-label="设备 ID" value={device.id} readOnly /></FieldRow>
        <DeviceText label="设备名称" value={device.name} disabled={disabled} commit={name => commit(() => ({ name }))} />
        <FieldRow label="设备类型"><Select label="设备类型" value={String(device.type || 'pole')} options={deviceTypes} disabled={disabled} onValueChange={type => commit(() => ({ type }))} /></FieldRow>
        <DeviceText label="父设备 ID" value={device.parentId} disabled={disabled} commit={parentId => commit(() => ({ parentId: parentId.trim() || null }))} />
        {Boolean(device.parentId) && <p>父设备 {String(parent?.name || device.parentId)}</p>}
        {warning && <p role="status">{warning}</p>}
        <FieldRow label="资源类型"><Select label="资源类型" value={String(device.resourceType || 'model')} disabled={disabled} options={[{ value: 'model', label: '模型' }, { value: 'image', label: '图片' }]} onValueChange={resourceType => commit(() => ({ resourceType }))} /></FieldRow>
        <div className="w3dr-traffic-device-resource"><DeviceText label="资源 URL" value={device.resourceUrl} disabled={disabled} commit={resourceUrl => commit(() => ({ resourceUrl }))} /><Button disabled={disabled} onClick={openResource}>选择资源</Button></div>
        {!String(device.resourceUrl || '').trim() && <p role="status">尚未设置资源</p>}
        {xyz.every(value => value === 0) && <p role="status">设备坐标为原点，可填写坐标或在场景中拾取。</p>}
        <div className="w3dr-traffic-device-vector">{['X', 'Y', 'Z'].map((axis, index) => <FieldRow label={'坐标 ' + axis} key={axis}><NumericField aria-label={'设备坐标 ' + axis} value={rounded(xyz[index])} step={0.0001} nullable disabled={disabled} onValueCommit={value => commit((current, component) => {
            const next = deviceVector(current.xyz); next[index] = rounded(value ?? 0);
            return xyzDevicePatch(component.config.coordinateSystem, next);
        })} /></FieldRow>)}</div>
        <GeoFields key={JSON.stringify(device.lngLat)} device={device} geoMode={geoMode} disabled={disabled} commit={commit} />
        <div className="w3dr-traffic-device-vector">{['X', 'Y', 'Z'].map((axis, index) => <FieldRow label={'旋转 ' + axis + ' (°)'} key={axis}><NumericField aria-label={'设备旋转 ' + axis} value={rotation[index]} nullable disabled={disabled} onValueCommit={value => commit(current => {
            const next = deviceVector(current.rotation); next[index] = value ?? 0; return { rotation: next };
        })} /></FieldRow>)}</div>
        <FieldRow label="缩放"><NumericField aria-label="设备缩放" value={deviceNumber(device.scale ?? 1, 1)} step={0.1} nullable disabled={disabled} onValueCommit={value => commit(() => ({ scale: value ?? 1 }))} /></FieldRow>
        <Button disabled={disabled || !canPick} onClick={pick}>开始拾取坐标</Button>
    </div>;
}
