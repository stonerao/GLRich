import { useState, useSyncExternalStore } from 'react';
import { Link2 } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton, Select } from '@w3d/ui';
import { asRecord, bindingFields, type BindingProperty, type W3DSession } from '../../core/index.js';

export function VariableBinding({ session, componentId, property, disabled }: { session: W3DSession; componentId: string; property: BindingProperty; disabled?: boolean }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), component = snapshot.document.components.find(item => item.id === componentId), current = asRecord(component?.variableBindings)[property];
    const [open, setOpen] = useState(false), [name, setName] = useState(''), [error, setError] = useState('');
    const [base, setBase] = useState<{ session: W3DSession; componentId: string; property: BindingProperty; current: unknown } | null>(null);
    const field = bindingFields[property], variables = session.availableVariables().filter(item => field.types.includes(item.type));
    const options = [{ value: '0', label: '未绑定变量' }, ...variables.map((item, index) => ({ value: String(index + 1), label: `${item.label} (${item.type}${item.bindingScope === 'page' ? '，页面变量' : ''})` }))];
    if (name && !variables.some(item => item.name === name)) options.push({ value: '-1', label: name + '（未找到适用变量）' });
    const active = typeof current === 'string' && Boolean(current.trim());
    return <><IconButton label={`绑定${field.label}变量`} disabled={disabled} className={active ? 'w3dr-binding-active' : undefined} aria-pressed={active} onClick={() => { setBase({ session, componentId, property, current }); setName(typeof current === 'string' ? current : ''); setError(''); setOpen(true); }}><Link2 size={13} /></IconButton>
        <Dialog open={open} onOpenChange={setOpen}><DialogContent title={field.label + '变量绑定'} description="变量在运行副本中驱动属性，作者配置保留为未绑定时的值。"><Select label="选择变量" value={name ? String(variables.findIndex(item => item.name === name) + 1 || -1) : '0'} options={options} onValueChange={value => { if (value !== '-1') setName(value === '0' ? '' : variables[Number(value) - 1].name); }} />
            {variables.some(item => item.bindingScope === 'page') && <p>页面变量由当前二维页面提供；同名时使用页面变量。</p>}{active && <p>当前绑定：{variables.find(item => item.name === current)?.label ?? String(current)}</p>}{error && <p className="w3dr-error" role="alert">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={() => setOpen(false)}>取消</Button><Button onClick={() => setName('')}>清除绑定</Button><Button variant="primary" disabled={disabled} onClick={() => {
                try { if (!base || base.session !== session || base.componentId !== componentId || base.property !== property) throw new Error('绑定目标已变化，请重新打开'); session.execute({ type: 'update_component_binding', id: componentId, property, name: name || null, expectedCurrent: base.current }); setOpen(false); }
                catch (reason) { setError(reason instanceof Error ? reason.message : '绑定失败'); }
            }}>保存绑定</Button></div>
        </DialogContent></Dialog>
    </>;
}
