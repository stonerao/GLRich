import { useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { asRecord, createPublicDataSource, savePublicDataSource, type Config, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { DataSourceFields } from '../Fields.js';
import { VariableManager } from '../../variables/Manager.js';

export function PublicDataForm({ session, runtime, expectedConfig, initial, mode, onClose }: { session: W3DSession; runtime: W3DRuntime | null; expectedConfig: unknown; initial?: Config; mode?: string; onClose(): void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), [variables, setVariables] = useState(false);
    const [baseline] = useState(() => ({ ...createPublicDataSource(mode), ...structuredClone(initial || {}) })), [source, setSource] = useState(baseline), [error, setError] = useState(''), [discard, setDiscard] = useState(false);
    const close = () => { if (JSON.stringify(source) === JSON.stringify(baseline)) onClose(); else setDiscard(true); }, update = (patch: Config) => { setSource(current => ({ ...current, ...patch })); setError(''); };
    const save = () => { try { session.execute({ type: 'update_data_source_config', expectedConfig, config: savePublicDataSource(asRecord(expectedConfig), source) }); onClose(); } catch (reason) { setError(reason instanceof Error ? reason.message : '保存公共接口失败'); } };
    return <><Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title={initial ? '编辑公共接口' : '新增公共接口'} description="保存接口定义后，组件和告警可通过同一接口 ID 引用。" className="w3dr-public-data-form"><div className="w3dr-public-data-body" data-mogl-density="compact"><DataSourceFields source={source} update={update} project={snapshot.document} variables={session.availableVariables()} runtime={runtime} kind="public" onOpenVariables={() => setVariables(true)} /></div>{error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={close}>取消接口编辑</Button><Button variant="primary" onClick={save}>保存公共接口</Button></div></DialogContent></Dialog><Dialog open={discard} onOpenChange={setDiscard}><DialogContent title="放弃公共接口修改" description="当前未保存的接口草稿将被丢弃。"><div className="w3dr-dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑接口</Button><Button variant="danger" onClick={onClose}>放弃接口修改</Button></div></DialogContent></Dialog>{variables && <VariableManager session={session} onClose={() => setVariables(false)} />}</>;
}
