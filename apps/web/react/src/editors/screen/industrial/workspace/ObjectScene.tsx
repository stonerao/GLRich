import { Button, Checkbox, Select } from '@w3d/ui';
import type { IndustrialVisualCommand } from '../controls/model';
import type { useIndustrialObjects } from './useObjects';

interface Props {
    objects: ReturnType<typeof useIndustrialObjects>;
    disabled: boolean;
    owner: string;
    visual: (value: IndustrialVisualCommand) => Promise<boolean>;
    switchSource: (value: string) => Promise<void>;
}

export function ObjectScene({ objects, disabled, owner, visual, switchSource }: Props) {
    const { selected, kind, source } = objects;
    if (!selected) return null;
    return (
        <>
            <Select
                label={kind === 'patrol' ? '巡视场景功能' : '实体跟踪功能'}
                value={objects.configured ? JSON.stringify(objects.configured) : 'auto'}
                disabled={disabled}
                options={[
                    { value: 'auto', label: '唯一实例时自动绑定' },
                    ...objects.sources.map((item) => ({
                        value: JSON.stringify(item.ref),
                        label: item.name
                    })),
                    ...(objects.configured &&
                    !objects.sources.some((item) => item.ref === objects.configured)
                        ? [
                              {
                                  value: JSON.stringify(objects.configured),
                                  label: '当前引用：' + objects.configured
                              }
                          ]
                        : [])
                ]}
                onValueChange={(value) => {
                    void switchSource(value === 'auto' ? '' : JSON.parse(value));
                }}
            />
            {!source && (
                <p role="status">
                    {objects.sources.length > 1 && !objects.configured
                        ? '请选择唯一的三维场景功能。'
                        : '三维呈现尚未接入，运行操作仍以工业会话为准。'}
                </p>
            )}
            {source && (
                <>
                    <div className="industrial-workspace-actions">
                        {kind === 'tracker' ? (
                            <>
                                <Button
                                    size="sm"
                                    disabled={disabled || !source.status.ready}
                                    onClick={() => {
                                        void visual({
                                            action: 'focus',
                                            kind,
                                            featureRef: source.ref,
                                            entityRef: selected.id
                                        });
                                    }}
                                >
                                    定位
                                </Button>
                                <Button
                                    size="sm"
                                    disabled={disabled || !source.status.ready}
                                    onClick={() => {
                                        void visual({
                                            action: 'follow',
                                            kind,
                                            featureRef: source.ref,
                                            entityRef: selected.id,
                                            owner
                                        });
                                    }}
                                >
                                    跟随对象
                                </Button>
                            </>
                        ) : (
                            (['external', 'monitor'] as const).map((mode) => (
                                <Button
                                    key={mode}
                                    size="sm"
                                    disabled={disabled || !source.status.ready}
                                    aria-pressed={
                                        source.status.view?.mode === mode &&
                                        source.status.view.owner === owner
                                    }
                                    onClick={() => {
                                        void visual({
                                            action: 'view',
                                            kind,
                                            featureRef: source.ref,
                                            entityRef: selected.id,
                                            mode,
                                            owner
                                        });
                                    }}
                                >
                                    {mode === 'external' ? '第三人称跟随' : '目标观察'}
                                </Button>
                            ))
                        )}
                        <Button
                            size="sm"
                            disabled={
                                disabled ||
                                (kind === 'patrol'
                                    ? source.status.view?.owner !== owner
                                    : source.status.runtimeFollow?.owner !== owner)
                            }
                            onClick={() => {
                                void visual({
                                    action: 'release',
                                    kind,
                                    featureRef: source.ref,
                                    owner
                                });
                            }}
                        >
                            释放视角
                        </Button>
                    </div>
                    {kind === 'patrol' && source.status.tracks && (
                        <>
                            <div className="industrial-workspace-filters">
                                {(['history', 'future', 'all'] as const).map((field, index) => (
                                    <label key={field}>
                                        <Checkbox
                                            checked={source.status.tracks?.[field] === true}
                                            disabled={disabled}
                                            onCheckedChange={(checked) => {
                                                void visual({
                                                    action: 'tracks',
                                                    kind,
                                                    featureRef: source.ref,
                                                    tracks: { [field]: checked === true }
                                                });
                                            }}
                                        />
                                        {['已行驶轨迹', '未来计划路线', '全部可见巡视对象'][index]}
                                    </label>
                                ))}
                            </div>
                            <Select
                                label="巡视轨迹历史范围"
                                value={source.status.tracks.range}
                                disabled={disabled}
                                options={[
                                    { value: 'recent', label: '最近 2 分钟' },
                                    { value: 'mission', label: '本次任务' }
                                ]}
                                onValueChange={(value) => {
                                    if (value === 'recent' || value === 'mission')
                                        void visual({
                                            action: 'tracks',
                                            kind,
                                            featureRef: source.ref,
                                            tracks: { range: value }
                                        });
                                }}
                            />
                        </>
                    )}
                </>
            )}
        </>
    );
}
