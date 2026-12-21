import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Input, Select } from '@w3d/ui';
import { BIM_RUNTIME_STYLE_PRESETS, normalizeRuntimeStyle } from '@w3d/model';
import { asRecord, type BimBinding, type W3DSession } from '../../../core/index.js';
import { downloadBimFile } from '../tree/data.js';
import { importBimPresets, readBimPresets, type BimRuntimePreset } from './data.js';

interface PendingRemoval { preset: BimRuntimePreset; presets: BimRuntimePreset[]; expected: unknown }

export function BimPresets({ session, binding, disabled, change, run }: { session: W3DSession; binding: BimBinding; disabled: boolean; change(update: (binding: BimBinding) => BimBinding): void; run(action: () => string): void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), raw = asRecord(snapshot.document.ui).bimRuntimePresets, custom = readBimPresets(raw), all: BimRuntimePreset[] = [...BIM_RUNTIME_STYLE_PRESETS, ...custom];
    const [key, setKey] = useState('default'), [name, setName] = useState(''), [error, setError] = useState(''), [loading, setLoading] = useState(false), [remove, setRemove] = useState<PendingRemoval | null>(null), file = useRef<HTMLInputElement>(null), operation = useRef(0), mounted = useRef(false);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; operation.current++; }; }, []);
    const selected = all.find(item => item.key === key) || all[0], isCustom = custom.some(item => item.key === selected.key);
    const write = (presets: BimRuntimePreset[], expectedPresets: unknown = raw) => { session.execute({ type: 'update_bim_presets', presets, expectedPresets }); };
    const removePreset = () => { if (!remove) return; try { write(remove.presets.filter(item => item.key !== remove.preset.key), remove.expected); setRemove(null); setKey('default'); setName(''); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '删除预设失败'); } };
    const save = (duplicate: boolean) => run(() => {
        const label = name.trim() || (duplicate ? selected.label + ' 副本' : `自定义预设 ${custom.length + 1}`), prior = duplicate ? undefined : custom.find(item => item.label === label), preset: BimRuntimePreset = { ...prior, key: prior?.key || crypto.randomUUID(), label, style: { ...asRecord(prior?.style), ...normalizeRuntimeStyle(duplicate ? selected.style : binding.runtimeStyleDefaults) } };
        write(prior ? custom.map(item => item.key === prior.key ? preset : item) : [...custom, preset]); setKey(preset.key); setName(label); return duplicate ? '已复制项目预设' : '已保存项目预设';
    });
    const importFile = async (value: File) => {
        const token = ++operation.current, baseline = raw; setLoading(true); setError('');
        try { const text = await value.text(); if (!mounted.current || token !== operation.current) return; const result = importBimPresets(custom, JSON.parse(text)); if (!result.imported) throw new Error('未从文件中解析到预设'); write(result.presets, baseline); setKey(result.selected || 'default'); setName(result.presets.find(item => item.key === result.selected)?.label || ''); }
        catch (reason) { if (mounted.current && token === operation.current) setError(reason instanceof Error ? reason.message : '预设导入失败'); }
        finally { if (mounted.current && token === operation.current) setLoading(false); }
    };
    return <section aria-label="BIM 样式预设"><FieldRow label="运行样式预设"><Select label="BIM 运行样式预设" value={selected.key} options={all.map(item => ({ value: item.key, label: item.label }))} onValueChange={value => { setKey(value); setName(all.find(item => item.key === value)?.label || ''); }} /></FieldRow>
        <div className="w3dr-device-actions"><Button size="sm" disabled={disabled} onClick={() => run(() => { change(value => ({ ...value, runtimeStyleDefaults: { ...value.runtimeStyleDefaults, ...normalizeRuntimeStyle(selected.style) } })); return '已应用运行样式预设'; })}>应用预设</Button><Button size="sm" onClick={() => file.current?.click()} disabled={loading}>导入预设</Button><Button size="sm" onClick={() => run(() => { downloadBimFile(JSON.stringify(selected, null, 2), 'application/json;charset=utf-8;', 'bim-runtime-preset'); return '已导出运行样式预设'; })}>导出预设 JSON</Button></div>
        <input ref={file} aria-label="BIM 预设 JSON 文件" hidden type="file" accept="application/json,.json" disabled={loading} onChange={event => { const value = event.target.files?.[0]; event.target.value = ''; if (value) void importFile(value); }} />
        <FieldRow label="项目预设名称"><Input aria-label="BIM 项目预设名称" value={name} placeholder="例如：冷站告警联动" onChange={event => setName(event.target.value)} /></FieldRow>
        <div className="w3dr-device-actions"><Button size="sm" onClick={() => save(false)}>保存预设</Button><Button size="sm" disabled={!isCustom} onClick={() => run(() => { const label = name.trim() || `自定义预设 ${custom.length + 1}`; write(custom.map(item => item.key === selected.key ? { ...item, label } : item)); return '已重命名项目预设'; })}>重命名预设</Button><Button size="sm" onClick={() => save(true)}>复制预设</Button><Button size="sm" disabled={!isCustom} onClick={() => { setError(''); setRemove({ preset: selected, presets: custom, expected: raw }); }}>删除预设</Button></div>
        {error && <p role="alert" className="w3dr-error">{error}</p>}
        <Dialog open={remove !== null} onOpenChange={open => { if (!open) setRemove(null); }}><DialogContent title="删除 BIM 项目预设" description="已应用到模型的样式会保留；删除可撤销。"><p>确定删除“{remove?.preset.label}”？</p>{error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={() => setRemove(null)}>取消</Button><Button variant="danger" onClick={removePreset}>确认删除预设</Button></div></DialogContent></Dialog>
    </section>;
}
