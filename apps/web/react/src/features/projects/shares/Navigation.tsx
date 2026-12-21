import { Checkbox, FormField, Input, Select, Switch } from '@w3d/ui';
import type { ShareRouteNavConfig } from '../../../api/shares';
import {
    normalizeShareRouteNavConfig,
    shareRouteNavPositionOptions,
    shareRouteNavPresetOptions
} from './routeNavConfig';

export function ShareNavigationFields({
    value,
    change,
    disabled
}: {
    value: ShareRouteNavConfig;
    change(value: ShareRouteNavConfig): void;
    disabled: boolean;
}) {
    const config = normalizeShareRouteNavConfig(value),
        locked = disabled || !config.visible;
    const patch = (next: ShareRouteNavConfig) => change({ ...config, ...next });
    const toggles = [
        { key: 'defaultCollapsed', label: '默认收起' },
        { key: 'showProjectName', label: '项目名称' },
        { key: 'showHomeBadge', label: '首页标识' },
        { key: 'showPageIcon', label: '页面图标' }
    ] as const;
    return (
        <section className="share-navigation-fields">
            <div className="section-heading">
                <h3>路由列表样式</h3>
                <label className="share-switch">
                    显示路由列表
                    <Switch
                        aria-label="显示路由列表"
                        disabled={disabled}
                        checked={config.visible}
                        onCheckedChange={(visible) => patch({ visible })}
                    />
                </label>
            </div>
            <div className="share-form-grid">
                <FormField label="样式预设">
                    {(props) => (
                        <Select
                            {...props}
                            label="样式预设"
                            disabled={locked}
                            value={config.preset}
                            options={shareRouteNavPresetOptions}
                            onValueChange={(preset) => patch({ preset: preset as typeof config.preset })}
                        />
                    )}
                </FormField>
                <FormField label="展开位置">
                    {(props) => (
                        <Select
                            {...props}
                            label="展开位置"
                            disabled={locked}
                            value={config.position}
                            options={shareRouteNavPositionOptions}
                            onValueChange={(position) => patch({ position: position as typeof config.position })}
                        />
                    )}
                </FormField>
                <FormField label="面板宽度">
                    {(props) => (
                        <Input
                            {...props}
                            type="number"
                            min={240}
                            max={420}
                            step={10}
                            disabled={locked}
                            value={config.width}
                            onChange={(event) => patch({ width: event.target.valueAsNumber })}
                        />
                    )}
                </FormField>
                <FormField label="强调色">
                    {(props) => (
                        <Input
                            {...props}
                            type="color"
                            disabled={locked}
                            value={config.accentColor}
                            onChange={(event) => patch({ accentColor: event.target.value })}
                        />
                    )}
                </FormField>
            </div>
            <div className="share-navigation-toggles">
                {toggles.map((toggle) => (
                    <label key={toggle.key}>
                        <Checkbox
                            aria-label={toggle.label}
                            disabled={locked}
                            checked={config[toggle.key]}
                            onCheckedChange={(checked) => patch({ [toggle.key]: checked === true })}
                        />
                        {toggle.label}
                    </label>
                ))}
            </div>
            <div
                className={'share-navigation-preview preset-' + config.preset}
                aria-label="路由列表预览"
                data-visible={config.visible}
                style={{ borderColor: config.accentColor }}
            >
                {config.showProjectName && <strong>项目路由</strong>}
                <div style={{ color: config.accentColor }}>
                    {config.showPageIcon && <span aria-hidden>▤</span>}首页{config.showHomeBadge && <small>首页</small>}
                </div>
                <div>{config.showPageIcon && <span aria-hidden>▤</span>}数据总览</div>
            </div>
        </section>
    );
}
