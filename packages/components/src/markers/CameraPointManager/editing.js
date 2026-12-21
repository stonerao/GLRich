import { CameraPointDraft, clonePoints, createCameraPoint } from './points.js';
import { importCameraDxf, importCameraJson, cameraImportReview, applyCameraImport, exportCameraDxf, exportCameraJson } from './cad.js';
import { getPointIcon } from './icons.js';

export class CameraPointEditing {
    constructor(component) {
        this.component = component;
        this.owner = '';
        this.draft = null;
        this.selected = [];
        this.surfaceMode = false;
        this.baseSignature = '';
        this.saving = false;
    }
    snapshot() {
        return clonePoints({ enabled: this.component.config.industrial?.enabled === true, owner: this.owner, dirty: this.draft?.dirty || false,
            revision: this.draft?.revision || 0, undo: this.draft?.history.length || 0, redo: this.draft?.future.length || 0, selected: this.selected,
            points: this.draft?.points || this.component.config.points || [],
            icons: Object.fromEntries((this.draft?.points || this.component.config.points || []).map(point => [point.id, getPointIcon({ ...point, type: 'camera' }, this.selected.includes(point.id))])),
            cad: this.component.config.cad || {}, surfaceMode: this.surfaceMode, saving: this.saving });
    }
    begin(owner) {
        if (!this.component.config.industrial?.enabled) throw new Error('此组件未启用工业点位管理');
        if (!owner || this.owner && this.owner !== owner) throw new Error('点位正在另一个编辑器中编辑');
        if (!this.draft) {
            this.baseSignature = JSON.stringify(this.component.config.points || []);
            this.draft = new CameraPointDraft(this.component.config.points || [], this.component.config.cad?.sourceHash || '');
            this.owner = owner;
        }
        return this.snapshot();
    }
    assert(owner) {
        if (!this.draft || this.owner !== owner) throw new Error('点位编辑会话已失效');
        if (this.saving) throw new Error('点位正在保存');
        if (JSON.stringify(this.component.config.points || []) !== this.baseSignature) throw new Error('点位配置已被其它操作更新，请放弃草稿后重新打开');
    }
    async render() {
        await this.component._syncPoints((this.draft?.points || this.component.config.points).map(point => this.component._normalizeIncomingPoints([point])[0]));
        if (this.component._disposed) throw new Error('场景已卸载，点位回执已取消');
        this.selected = this.selected.filter(id => (this.draft?.points || this.component.config.points).some(point => point.id === id));
        this.component._refreshDirection();
        this.component.scene?.eventSystem?.invalidateInteractiveCache?.();
        this.component.scene?.getRuntimeService?.('render')?.invalidate('camera-points');
        this.component.emit('pointDraftChanged', this.snapshot());
        return this.snapshot();
    }
    async apply(owner, command) {
        this.assert(owner);
        if (command.type === 'add') {
            const sheet = this.component.config.cad?.sheets?.find(value => value.id === command.sheetId);
            if (!sheet) throw new Error('请先选择有效图纸');
            let sequence = this.draft.points.length + 1;
            while (this.draft.points.some(point => point.deviceCode === `CAM-${String(sequence).padStart(3, '0')}`)) sequence++;
            command = { type: 'add', point: createCameraPoint(command.position, { name: `摄像头 ${sequence}`, deviceCode: `CAM-${String(sequence).padStart(3, '0')}`, ...command.point, area: sheet.name, plan: { sheetId: sheet.id, sourceHash: this.component.config.cad.sourceHash } }) };
        }
        this.draft.apply(command);
        return this.render();
    }
    async history(owner, action) { this.assert(owner); this.draft[action](); return this.render(); }
    async discard(owner) {
        if (owner !== this.owner || this.saving) throw new Error('点位编辑会话已失效或正在保存');
        this.draft = null; this.owner = ''; this.surfaceMode = false;
        return this.render();
    }
    prepare(owner) {
        this.assert(owner);
        return clonePoints({ revision: this.draft.revision, config: { points: this.draft.points, cad: this.component.config.cad, industrial: this.component.config.industrial } });
    }
    /** persist 必须由有写权限的宿主执行项目 CAS；失败保留草稿，成功才替换已保存配置。 */
    async save(owner, persist) {
        const prepared = this.prepare(owner);
        if (typeof persist !== 'function') throw new Error('宿主未提供项目版本保存接口');
        this.saving = true;
        try {
            const receipt = await persist(prepared.config);
            if (receipt?.success !== true) throw new Error(receipt?.message || '项目保存未确认');
            this.component.config.points = clonePoints(prepared.config.points);
            this.baseSignature = JSON.stringify(this.component.config.points);
            this.draft.accept();
            this.component.emit('updated', { pointCount: this.draft.points.length });
            return { ...this.snapshot(), saving: false, receipt };
        } finally { this.saving = false; }
    }
    select(ids = []) {
        const available = this.draft?.points || this.component.config.points;
        if (ids.some(id => !available.some(point => point.id === id))) throw new Error('点位不存在');
        this.selected = [...new Set(ids)];
        this.component._refreshDirection();
        this.component.emit('cameraPointSelection', this.snapshot());
        return this.snapshot();
    }
    review(owner, text, format) {
        this.assert(owner);
        const hash = this.component.config.cad.sourceHash;
        const incoming = format === 'dxf' ? importCameraDxf(text, hash) : importCameraJson(text, hash);
        return cameraImportReview(this.draft.points, incoming, hash);
    }
    async import(owner, review) {
        this.assert(owner);
        return this.apply(owner, { type: 'replace', points: applyCameraImport(this.draft.points, review, this.component.config.cad.sourceHash) });
    }
    async export(format) {
        const points = this.draft?.points || this.component.config.points, cad = this.component.config.cad;
        if (format !== 'dxf') return exportCameraJson(points, cad.sourceHash);
        let lines = [];
        if (cad.geometryUrl) {
            const resolver = this.component.scene.loaderManager.getAssetUrlResolver();
            if (!resolver) throw new Error('图纸资源身份尚未就绪');
            lines = await (await resolver.fetch(cad.geometryUrl)).json();
        }
        return exportCameraDxf(lines, points, cad.sourceHash, cad.annotations || []);
    }
}
