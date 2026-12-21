import { Button, OverlayAppearance, Select } from '@w3d/ui';
import { elapsed } from '../controls/model';
import type { ScreenRendererProps } from '../../types';
import { ObjectPanel, actionLabels } from './ObjectPanel';
import { useIndustrialControls } from './useControls';
import { workspaceAppearance } from './theme';
import './style.css';

export function IndustrialControlsRenderer(props: ScreenRendererProps) {
    const { editing, interacting } = props;
    const {
        option,
        visible,
        scene,
        snapshot,
        error,
        busy,
        objects,
        controls,
        disabled,
        selected,
        recovery,
        recoverable,
        recover,
        command,
        owner,
        visual,
        switchSource,
        refresh
    } = useIndustrialControls(props);
    const appearance = workspaceAppearance(option.themePreset, option.density);
    return (
        <OverlayAppearance value={appearance}><section
            className="industrial-workspace"
            data-runtime-control={!editing || interacting || undefined}
            data-density={typeof option.density === 'string' ? option.density : undefined}
            data-control-presentation={typeof option.presentation === 'string' ? option.presentation : undefined}
            style={appearance}
            aria-label={String(option.heading || '工业运行控制')}
            aria-busy={busy}
        >
            <header className="industrial-workspace-header">
                <h3>{String(option.heading || '工业运行控制')}</h3>
                <span>{snapshot?.context.mode === 'sandbox' ? '本地演示' : '业务会话'}</span>
                <Button size="sm" disabled={!visible || busy || option.dataMode !== 'bound' || !scene.target} onClick={() => { void refresh(); }}>刷新状态</Button>
            </header>
            <div className="industrial-workspace-body">
                {(error || scene.message || objects.permissionError) && (
                    <p role="alert" className="form-error">
                        {error || scene.message || objects.permissionError}
                    </p>
                )}
                {option.dataMode === 'bound' && !error && !scene.message && !objects.permissionError && (!snapshot || snapshot.context.phase !== 'ready' || !controls) && (
                    <p role="status">{snapshot?.context.message || '等待工业运行状态'}</p>
                )}
                {option.dataMode === 'bound' && snapshot?.context.mode === 'sandbox' && <p role="status">本地演示 · 正式任务与巡视记录不可写</p>}
                {option.dataMode === 'bound' && controls?.operations.replay && <p role="status">运行回放只读，重新演示后恢复运行操作</p>}
                {objects.notice && <p role="status">{objects.notice}</p>}
                {option.dataMode !== 'bound' ? (
                    <p role="status">
                        {option.dataMode === 'sample'
                            ? '示例模式不会控制实际场景或写入业务记录'
                            : '请绑定工业场景并切换到已绑定模式'}
                    </p>
                ) : (
                    <>
                        <div className="industrial-workspace-clock">
                            <span>运行 {elapsed(controls?.operations.seconds)}</span>
                            <span>生产 {elapsed(controls?.production.seconds)}</span>
                        </div>
                        <div className="industrial-workspace-actions">
                            {Object.entries(controls?.actions || {}).map(([type, action]) => (
                                <Button
                                    key={type}
                                    size="sm"
                                    title={action.reason}
                                    disabled={disabled || !action.enabled}
                                    onClick={() => {
                                        void command(action.command);
                                    }}
                                >
                                    {actionLabels[type] || type}
                                </Button>
                            ))}
                        </div>
                        <Select
                            label="工业控制 运行速率"
                            value={String(controls?.operations.rate || 1)}
                            disabled={disabled}
                            options={(controls?.rates || []).map((rate) => ({
                                value: String(rate.value),
                                label: `${rate.value} ×`,
                                disabled: !rate.enabled
                            }))}
                            onValueChange={(value) => {
                                const rate = controls?.rates.find(
                                    (item) => String(item.value) === value
                                );
                                if (rate) void command(rate.command);
                            }}
                        />
                        <Select
                            label="工业控制 演示情景"
                            value={controls?.operationsScenario || 'normal'}
                            disabled={disabled}
                            options={(controls?.scenarios || []).map((item) => ({
                                value: item.value,
                                label: item.value === 'normal' ? '日常运行' : '异常演示',
                                disabled: !item.enabled
                            }))}
                            onValueChange={(value) => {
                                const item = controls?.scenarios.find(
                                    (item) => item.value === value
                                );
                                if (item) void command(item.command);
                            }}
                        />
                        <Select
                            label="工业控制 运行对象"
                            value={selected ? JSON.stringify(selected.id) : 'choose'}
                            disabled={disabled || !controls?.objects.length}
                            options={[
                                { value: 'choose', label: '选择已有对象', disabled: true },
                                ...(controls?.objects || []).map((item) => ({
                                    value: JSON.stringify(item.id),
                                    label: `${item.name || item.id} · ${item.status}`
                                }))
                            ]}
                            onValueChange={(value) => objects.select(JSON.parse(value))}
                        />
                        <ObjectPanel
                            objects={objects}
                            disabled={disabled}
                            recovery={recovery}
                            recoverable={recoverable}
                            recover={recover}
                            command={command}
                            owner={owner}
                            visual={visual}
                            switchSource={switchSource}
                        />
                    </>
                )}
            </div>
        </section></OverlayAppearance>
    );
}
