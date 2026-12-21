import { useMemo, useState } from 'react';
import type { DataRecord, ScreenComponent } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, ScrollableTabsList, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { CodeEditor } from '../../../../shared/code-editor';
import { baseEventDefinitions, validateBaseEvents } from './base';
import { advancedEventLabels, validateAdvancedEvents } from './advanced';
import { templateList } from './templates';
import { useStagedDraftRegistration } from '../../plan/points/navigation';
import './style.css';

export type EventGroup = 'baseEvent' | 'advancedEvents';

export function EventScriptEditor({
    component,
    scripts,
    applyDraft,
    disabled,
    initialTrigger,
    group = 'baseEvent',
    close
}: {
    component: ScreenComponent;
    scripts: DataRecord;
    applyDraft: (draft: DataRecord) => void;
    disabled?: boolean;
    initialTrigger: string;
    group?: EventGroup;
    close: () => void;
}) {
    const advanced = group === 'advancedEvents',
        title = advanced ? '高级生命周期' : '基础事件';
    const [draft, setDraft] = useState(() => ({ ...scripts }));
    const markDraftInput = useStagedDraftRegistration(JSON.stringify(draft) !== JSON.stringify(scripts), close);
    const [selectedTrigger, setTrigger] = useState(initialTrigger),
        [panel, setPanel] = useState('validation'),
        [error, setError] = useState('');
    const blocked = Boolean(disabled);
    const validate = advanced ? validateAdvancedEvents : validateBaseEvents;
    const validation = useMemo(() => validate(draft), [draft, validate]);
    const definitions = advanced ? [] : baseEventDefinitions(component);
    const labels: Record<string, string> = advanced ? advancedEventLabels : Object.fromEntries(definitions.map((item) => [item.key, item.label]));
    const names = Object.keys(labels);
    const trigger = names.includes(selectedTrigger) ? selectedTrigger : names[0];
    const apply = () => {
        try {
            if (blocked) throw Error('组件当前不可编辑');
            const invalid = validate(draft);
            if (invalid) {
                setTrigger(invalid.trigger);
                setPanel('validation');
                throw Error(invalid.trigger + '：' + invalid.message);
            }
            applyDraft(draft);
            close();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '应用事件失败');
        }
    };
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            <DialogContent
                title={title + '编辑器'}
                description="修改后的函数会作为自定义代码写入对应事件分支，与蓝图一同保存。"
                className={'screen-event-dialog' + (advanced ? ' screen-event-dialog--advanced' : '')}
                onInputCapture={markDraftInput}
                onInteractOutside={(event) => event.preventDefault()}
            >
                <div className="screen-event-layout">
                    <section className="screen-event-source">
                        <Tabs
                            value={trigger}
                            onValueChange={(value) => {
                                setTrigger(value);
                                setError('');
                            }}
                        >
                            <ScrollableTabsList aria-label={title + '函数'}>
                                {names.map((name) => (
                                    <TabsTrigger key={name} value={name}>
                                        {labels[name] || name}
                                        {labels[name] && <span className="muted">{name}</span>}
                                        {typeof draft[name] === 'string' && String(draft[name]).trim() && (
                                            <span aria-label="已配置">·</span>
                                        )}
                                    </TabsTrigger>
                                ))}
                            </ScrollableTabsList>
                        </Tabs>
                        <code className="screen-event-signature">
                            async function {trigger}(
                            {advanced
                                ? 'e, components, node_modules'
                                : 'mouseEvent, components, chartEditStore, sourceComponentId'}
                            ) {'{'}
                        </code>
                        {advanced && (
                            <p className="muted screen-event-phase">
                                {trigger === 'vnodeBeforeMount'
                                    ? '此时组件 DOM 尚未创建，可调整运行配置。'
                                    : '此时组件 DOM 已创建，可访问图表和绑定交互。'}
                            </p>
                        )}
                        <CodeEditor
                            key={trigger}
                            label={title + '代码 ' + trigger}
                            language="javascript"
                            value={typeof draft[trigger] === 'string' ? (draft[trigger] as string) : ''}
                            onChange={(code) => {
                                setDraft((before) => ({ ...before, [trigger]: code }));
                                setError('');
                            }}
                            disabled={blocked}
                            height="480px"
                            editorOptions={{ fontSize: 14, lineNumbers: 'on' }}
                            ai={{ block: advanced ? 'lifecycleEvent' : 'baseEvent', event: trigger }}
                        />
                        <code className="screen-event-signature">{'}'}</code>
                    </section>
                    <Tabs className="screen-event-help" value={panel} onValueChange={setPanel}>
                        <TabsList>
                            <TabsTrigger value="validation">验证结果</TabsTrigger>
                            <TabsTrigger value="parameters">参数说明</TabsTrigger>
                            {advanced && <TabsTrigger value="examples">介绍案例</TabsTrigger>}
                        </TabsList>
                        <TabsContent value="validation">
                            {validation ? (
                                <div role="alert" className="screen-event-validation">
                                    <h3>语法需要修改</h3>
                                    <dl>
                                        <dt>错误函数</dt>
                                        <dd>{validation.trigger}</dd>
                                        <dt>错误类型</dt>
                                        <dd>{validation.name}</dd>
                                        <dt>错误信息</dt>
                                        <dd>{validation.message}</dd>
                                    </dl>
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => setTrigger(validation.trigger)}
                                    >
                                        定位到函数
                                    </Button>
                                </div>
                            ) : (
                                <div role="status">
                                    <h3>语法校验通过</h3>
                                    <p className="muted">已检查全部事件函数。运行结果请在页面预览中确认。</p>
                                </div>
                            )}
                        </TabsContent>
                        <TabsContent value="parameters">
                            {advanced ? (
                                <dl>
                                    <dt>e</dt>
                                    <dd>当前生命周期事件，component 指向当前组件，el 在渲染之后提供组件 DOM。</dd>
                                    <dt>this</dt>
                                    <dd>
                                        当前组件 API。props.chartConfig 访问运行配置，refs.vChartRef.chart 获取 ECharts
                                        实例，setupState.vEchartsSetOption() 应用配置，subTree.scopeId 提供样式作用域。
                                    </dd>
                                    <dt>components</dt>
                                    <dd>以组件 ID 为键访问页面内组件的配置、取值、显隐和已注册方法。</dd>
                                    <dt>node_modules / echarts</dt>
                                    <dd>内置 ECharts。可通过 echarts 或 node_modules.echarts 访问。</dd>
                                    <dt>资源释放</dt>
                                    <dd>
                                        使用当前脚本中的 setTimeout、setInterval、requestAnimationFrame、document
                                        创建节点或监听 e.el。组件释放时会清理这些资源。
                                    </dd>
                                </dl>
                            ) : (
                                <dl>
                                    <dt>mouseEvent</dt>
                                    <dd>当前事件数据，包含 componentId、component。业务触发器的数据位于 data。</dd>
                                    <dt>components</dt>
                                    <dd>
                                        以组件 ID 为键的运行时 API，支持
                                        config、getCurrentValue、setCurrentValue、getVisibility 和 setVisibility。
                                    </dd>
                                    <dt>chartEditStore</dt>
                                    <dd>
                                        运行文档的 componentList、editCanvasConfig；__glrichRuntime
                                        可读取组件配置、切换显示层、读取和设置页面变量。
                                    </dd>
                                    <dt>sourceComponentId</dt>
                                    <dd>发起事件的组件 ID。</dd>
                                    <dt>mounted</dt>
                                    <dd>组件在预览画布挂载后执行一次。编辑画布仅保存代码。</dd>
                                </dl>
                            )}
                            <p className="muted">支持 await。此处校验函数体语法，可在预览中检查实际数据和运行错误。</p>
                        </TabsContent>
                        {advanced && (
                            <TabsContent value="examples">
                                {templateList.map((template, index) => (
                                    <details key={template.description} className="screen-event-example">
                                        <summary>
                                            案例 {index + 1} · {template.description}
                                        </summary>
                                        <pre>{template.code}</pre>
                                    </details>
                                ))}
                            </TabsContent>
                        )}
                    </Tabs>
                </div>
                {blocked && (
                    <p role="status" className="muted">
                        组件当前不可编辑，草稿仍保留，可取消或等待后应用。
                    </p>
                )}
                {error && (
                    <p role="alert" className="form-error">
                        {error}
                    </p>
                )}
                <footer className="screen-event-actions">
                    <Button variant="secondary" onClick={close}>
                        取消
                    </Button>
                    <Button disabled={blocked} onClick={apply}>
                        应用到蓝图
                    </Button>
                </footer>
            </DialogContent>
        </Dialog>
    );
}
