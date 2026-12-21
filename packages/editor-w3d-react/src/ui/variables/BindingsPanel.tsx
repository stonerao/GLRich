import { useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Input, Select } from '@w3d/ui';
import {
    asRecord,
    bindingFields,
    type BindingProperty,
    type Config,
    type W3DComponent,
    type W3DSession
} from '../../core/index.js';
import { bindingPropertyOptions } from '../data/source/properties.js';

interface Draft {
    session: W3DSession;
    componentId: string;
    editing: boolean;
    property: string;
    name: string;
    baseline: Config;
}

export function VariableBindingsPanel({
    component,
    session
}: {
    component: W3DComponent;
    session: W3DSession;
}) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const current = snapshot.document.components.find((item) => item.id === component.id);
    const bindings = asRecord(current?.variableBindings),
        variables = session.availableVariables();
    const [draft, setDraft] = useState<Draft | null>(null),
        [error, setError] = useState('');
    const disabled = !current || current.locked;
    const options = current ? bindingPropertyOptions(current) : [];
    const labels = new Map(options.map((item) => [item.value, item.label]));
    const available =
        draft && Object.hasOwn(bindingFields, draft.property)
            ? variables.filter((item) =>
                  bindingFields[draft.property as BindingProperty].types.includes(item.type)
              )
            : variables;
    const open = (property = '') => {
        setDraft({
            session,
            componentId: component.id,
            editing: Boolean(property),
            property,
            name: typeof bindings[property] === 'string' ? String(bindings[property]).trim() : '',
            baseline: { ...bindings }
        });
        setError('');
    };
    const save = () => {
        if (!draft) return;
        try {
            if (draft.session !== session || draft.componentId !== component.id)
                throw Error('绑定目标已变化，请重新打开');
            const property = draft.editing ? draft.property : draft.property.trim();
            if (!property) throw Error('请选择或填写绑定属性');
            if (!draft.name) throw Error('请选择变量');
            if (!draft.editing && Object.hasOwn(draft.baseline, property))
                throw Error('该属性已有绑定，请编辑现有绑定');
            session.execute({
                type: 'update_component_binding',
                id: draft.componentId,
                property,
                name: draft.name,
                expectedCurrent: draft.baseline[property]
            });
            setDraft(null);
            setError('');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '保存变量绑定失败');
        }
    };
    const remove = (property: string) => {
        try {
            session.execute({
                type: 'update_component_binding',
                id: component.id,
                property,
                name: null,
                expectedCurrent: bindings[property]
            });
            setError('');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '删除变量绑定失败');
        }
    };
    const paths = draft
        ? [
              ...options,
              ...(draft.property && !options.some((item) => item.value === draft.property)
                  ? [{ value: draft.property, label: draft.property + '（已有或自定义）' }]
                  : [])
          ]
        : [];
    return (
        <section aria-label="组件变量绑定">
            <p className="w3dr-property-message">
                变量在运行副本中驱动组件属性；绑定和移除都可撤销。页面变量与场景变量同名时使用页面变量。
            </p>
            {error && !draft && (
                <p className="w3dr-error" role="alert">
                    {error}
                </p>
            )}
            {Object.entries(bindings).length ? (
                Object.entries(bindings).map(([property, value]) => {
                    const name = typeof value === 'string' ? value.trim() : String(value ?? ''),
                        variable = variables.find((item) => item.name === name);
                    return (
                        <section
                            className="w3dr-data-source-row"
                            key={property}
                            aria-label={'变量绑定 ' + property}
                        >
                            <strong>{labels.get(property) || property}</strong>
                            <p className="w3dr-property-message">
                                {variable?.label || name || '未配置变量'}
                                {variable
                                    ? ` · ${variable.type}${variable.bindingScope === 'page' ? ' · 页面变量' : ' · 场景变量'}`
                                    : ' · 变量不可用'}
                            </p>
                            <div className="w3dr-device-actions">
                                <Button
                                    size="sm"
                                    disabled={disabled}
                                    onClick={() => open(property)}
                                >
                                    编辑绑定
                                </Button>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={disabled}
                                    onClick={() => remove(property)}
                                >
                                    移除绑定
                                </Button>
                            </div>
                        </section>
                    );
                })
            ) : (
                <p className="w3dr-property-message">尚未配置变量绑定。</p>
            )}
            <Button size="sm" disabled={disabled} onClick={() => open()}>
                添加变量绑定
            </Button>
            <Dialog
                open={draft !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setDraft(null);
                        setError('');
                    }
                }}
            >
                <DialogContent
                    title={draft?.editing ? '编辑变量绑定' : '添加变量绑定'}
                    description="选择组件属性和变量；高级路径适用于已有嵌套属性。"
                >
                    {draft && (
                        <>
                            <FieldRow label="组件属性">
                                <Select
                                    label="变量绑定属性"
                                    value={draft.property ? 'path:' + draft.property : 'none'}
                                    disabled={draft.editing || disabled}
                                    options={[
                                        { value: 'none', label: '请选择属性' },
                                        ...paths.map((item) => ({
                                            value: 'path:' + item.value,
                                            label: item.label
                                        }))
                                    ]}
                                    onValueChange={(value) =>
                                        setDraft({
                                            ...draft,
                                            property: value === 'none' ? '' : value.slice(5)
                                        })
                                    }
                                />
                            </FieldRow>
                            <FieldRow label="高级属性路径">
                                <Input
                                    aria-label="变量绑定高级属性路径"
                                    value={draft.property}
                                    disabled={draft.editing || disabled}
                                    placeholder="例如 extra.enabled"
                                    onChange={(event) =>
                                        setDraft({ ...draft, property: event.target.value })
                                    }
                                />
                            </FieldRow>
                            <FieldRow label="变量">
                                <Select
                                    label="属性绑定变量"
                                    value={draft.name ? 'variable:' + draft.name : 'none'}
                                    disabled={disabled}
                                    options={[
                                        { value: 'none', label: '请选择变量' },
                                        ...available.map((item) => ({
                                            value: 'variable:' + item.name,
                                            label: `${item.label}（${item.type}${item.bindingScope === 'page' ? '，页面变量' : '，场景变量'}）`
                                        })),
                                        ...(draft.name &&
                                        !available.some((item) => item.name === draft.name)
                                            ? [
                                                  {
                                                      value: 'variable:' + draft.name,
                                                      label: draft.name + '（不可用或类型不匹配）'
                                                  }
                                              ]
                                            : [])
                                    ]}
                                    onValueChange={(value) =>
                                        setDraft({
                                            ...draft,
                                            name: value === 'none' ? '' : value.slice(9)
                                        })
                                    }
                                />
                            </FieldRow>
                            {!Object.hasOwn(bindingFields, draft.property) && (
                                <p className="w3dr-property-message">
                                    请确保变量类型与目标属性兼容。
                                </p>
                            )}
                        </>
                    )}
                    {error && (
                        <p className="w3dr-error" role="alert">
                            {error}
                        </p>
                    )}
                    <div className="w3dr-dialog-actions">
                        <Button
                            onClick={() => {
                                setDraft(null);
                                setError('');
                            }}
                        >
                            取消
                        </Button>
                        <Button variant="primary" disabled={disabled} onClick={save}>
                            保存绑定
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </section>
    );
}
