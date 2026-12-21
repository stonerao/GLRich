import { useCallback, useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { getDefaultActionConfig } from '@w3d/screen-core/blueprint';
import { Button, FieldRow, NumericField, Select } from '@w3d/ui';
import { DraftCode } from '../DraftCode';
import { ParameterValue, parameterSources } from '../parameters/Value';

export const defaultLayerCode = String(getDefaultActionConfig({ id: 'setDisplayLayer', type: 'pageState' }).code);

export function LayerSettings({
    config,
    change,
    disabled,
    pending
}: {
    config: DataRecord;
    change: (patch: DataRecord) => void;
    disabled: boolean;
    pending: (id: string, dirty: boolean) => void;
}) {
    const type = String(config.sourceType || 'static'),
        numeric = Number(config.sourceValue ?? 0);
    const [staged, setStaged] = useState(false);
    const reportPending = useCallback(
        (id: string, dirty: boolean) => {
            setStaged(dirty);
            pending(id, dirty);
        },
        [pending]
    );
    return (
        <section className="blueprint-fields">
            <FieldRow label="Layer 来源">
                <Select
                    label="Layer 来源"
                    value={type}
                    disabled={disabled || staged}
                    options={[...parameterSources, { value: 'customCode', label: '自定义代码' }]}
                    onValueChange={(sourceType) => change({ sourceType })}
                />
            </FieldRow>
            {type === 'customCode' ? (
                <>
                    <DraftCode
                        label="设置显示Layer函数"
                        language="javascript"
                        value={config.code}
                        defaultValue={defaultLayerCode}
                        disabled={disabled}
                        pending={reportPending}
                        change={(code) => change({ code })}
                    />
                    <details>
                        <summary>默认代码参考</summary>
                        <pre className="screen-event-example">{defaultLayerCode}</pre>
                    </details>
                </>
            ) : type === 'static' ? (
                <>
                    <FieldRow label="显示 Layer">
                        <NumericField
                            aria-label="显示 Layer"
                            value={Number.isFinite(numeric) ? numeric : null}
                            min={0}
                            step={1}
                            disabled={disabled}
                            onValueCommit={(value) => change({ sourceValue: String(value ?? 0) })}
                        />
                    </FieldRow>
                    <div className="blueprint-layer-presets" aria-label="Layer 预设">
                        {[0, 1, 2, 3].map((layer) => (
                            <Button
                                size="sm"
                                variant={numeric === layer ? 'primary' : 'secondary'}
                                disabled={disabled}
                                key={layer}
                                onClick={() => change({ sourceValue: String(layer) })}
                            >
                                {layer === 0 ? '全部' : 'L' + layer}
                            </Button>
                        ))}
                    </div>
                </>
            ) : (
                <ParameterValue
                    config={record(config)}
                    change={change}
                    disabled={disabled}
                    prefix="Layer "
                    showSource={false}
                    multiple={false}
                    transforms={false}
                />
            )}
            <p className="muted">0 显示全部顶层图层，其他值显示 layer=0 和当前 Layer 的顶层组件。</p>
        </section>
    );
}
