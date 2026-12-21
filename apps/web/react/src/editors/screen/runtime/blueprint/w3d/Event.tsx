import { useState, useSyncExternalStore } from 'react';
import type { ScreenDocument } from '@w3d/screen-core';
import type { BlueprintNodeData } from '@w3d/screen-core/blueprint';
import { Button } from '@w3d/ui';
import { useEmbeddedScenes } from '../../../w3d/scope';
import { EventFilter } from './Filter';
import { EventOutput } from './Output';
import { eventFieldOptions, sceneComponentOptions, targetTriggers } from './model';

export function W3DEventSettings({
    document,
    componentId,
    data,
    disabled,
    change
}: {
    document: ScreenDocument;
    componentId: string;
    data: BlueprintNodeData;
    disabled: boolean;
    change: (patch: Partial<BlueprintNodeData>) => void;
}) {
    const scenes = useEmbeddedScenes();
    useSyncExternalStore(scenes?.subscribe || (() => () => {}), scenes?.getSnapshot || (() => 0), () => 0);
    const [message, setMessage] = useState('');
    const components = sceneComponentOptions(document, componentId),
        fields = eventFieldOptions(document, componentId, data);
    const sample = data.w3dEventSample,
        available = scenes?.eventSample(componentId, data.trigger || '');
    return (
        <div className="blueprint-fields">
            <section className="blueprint-fields">
                <h4>事件采样</h4>
                <p className="muted">先进入此组件交互并触发事件，再读取对应样本。</p>
                <Button
                    size="sm"
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => {
                        const sample = scenes?.eventSample(componentId, data.trigger || '');
                        if (sample) {
                            change({ w3dEventSample: structuredClone(sample) });
                            setMessage('已读取当前场景的对应事件样本');
                        } else setMessage('当前场景暂无此事件样本，请先进入组件交互并触发事件。');
                    }}
                >
                    读取最近一次采样
                </Button>
                {sample && (
                    <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        onClick={() => {
                            change({ w3dEventSample: undefined });
                            setMessage('已清除草稿中的采样');
                        }}
                    >
                        清除采样
                    </Button>
                )}
                <p role="status" className="muted">
                    {message || (sample ? '草稿已保存事件样本' : available ? '当前事件样本可读取' : '等待当前事件样本')}
                </p>
                {sample && (
                    <details>
                        <summary>查看事件样本</summary>
                        <pre className="blueprint-event-sample">{JSON.stringify(sample, null, 2)}</pre>
                    </details>
                )}
            </section>
            {targetTriggers.includes(data.trigger || '') && (
                <EventFilter
                    value={data.w3dTargetFilter}
                    components={components}
                    fields={fields}
                    disabled={disabled}
                    change={(w3dTargetFilter) => change({ w3dTargetFilter })}
                />
            )}
            <EventOutput
                document={document}
                componentId={componentId}
                data={data}
                components={components}
                disabled={disabled}
                change={(w3dEventOutputMappings) => change({ w3dEventOutputMappings })}
            />
        </div>
    );
}
