import { useState } from 'react';
import { Button } from '@w3d/ui';
import { asRecord, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { cameraTarget, newCameraPoint, records, styles } from './data.js';
import { CameraPoints } from './Points.js';
import { CameraStyles, type CameraAssets } from './Styles.js';
import { CameraEvents } from './Events.js';

export function CameraEditor({ component, session, runtime, assets }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; assets?: CameraAssets }) {
    const [modal, setModal] = useState<'points' | 'styles' | 'events' | null>(null), [index, setIndex] = useState(0), [error, setError] = useState(''), points = records(component.config.points);
    const add = () => { try { const current = cameraTarget(session, runtime, component.id), points = records(current.config.points); session.execute({ type: 'update_component', id: component.id, config: { points: [...points, newCameraPoint(current.config)] } }); setIndex(points.length); setModal('points'); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '新增摄像头失败'); } };
    return <section aria-label="摄像头点位配置" className="w3dr-camera-editor"><p className="w3dr-property-message">已配置点位：{points.length} 个 · 样式类型：{styles(component.config).length} 个</p>{Boolean(asRecord(component.config.industrial).enabled) && <p className="w3dr-property-message">工业安装点位；此面板修改工程草稿，持久化请保存三维工程。CAD 批量事务在二维点位工作区。</p>}{error && <p className="w3dr-error" role="alert">{error}</p>}<div className="w3dr-camera-actions"><Button size="sm" onClick={() => { setIndex(0); setModal('points'); }}>管理点位</Button><Button size="sm" disabled={component.locked} onClick={add}>快速新增</Button><Button size="sm" onClick={() => setModal('styles')}>摄像头样式编辑</Button><Button size="sm" onClick={() => setModal('events')}>事件与弹窗配置</Button></div>
        {modal === 'points' && <CameraPoints component={component} session={session} runtime={runtime} initialIndex={index} onClose={() => setModal(null)} />}{modal === 'styles' && <CameraStyles component={component} session={session} runtime={runtime} assets={assets} onClose={() => setModal(null)} />}{modal === 'events' && <CameraEvents component={component} session={session} runtime={runtime} onClose={() => setModal(null)} />}
    </section>;
}
