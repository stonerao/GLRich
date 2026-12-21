import { Button, Select } from '@w3d/ui';
import { elapsed, type IndustrialControls, type IndustrialVisualCommand } from '../controls/model';
import { ObjectScene } from './ObjectScene';
import type { useIndustrialObjects } from './useObjects';

export const actionLabels: Record<string, string> = {
    'operations.play': '继续运行',
    'operations.pause': '暂停运行',
    'operations.restart': '重新运行',
    'production.enter': '进入生产讲解',
    'production.exit': '退出生产讲解',
    'production.play': '播放生产流程',
    'production.pause': '暂停生产流程',
    start: '开始巡视',
    pause: '暂停巡视',
    resume: '继续巡视',
    return: '返航',
    offline: '模拟断联',
    online: '恢复通信',
    inspect: '开始检查',
    continue: '继续任务'
};
interface Props {
    objects: ReturnType<typeof useIndustrialObjects>;
    disabled: boolean;
    recovery?: IndustrialControls['recoveries'][number];
    recoverable: boolean;
    recover: () => void;
    command: (value: { type: string }) => Promise<boolean>;
    owner: string;
    visual: (value: IndustrialVisualCommand) => Promise<boolean>;
    switchSource: (value: string) => Promise<void>;
}

export function ObjectPanel({
    objects,
    disabled,
    recovery,
    recoverable,
    recover,
    command,
    owner,
    visual,
    switchSource
}: Props) {
    const { selected, inspector } = objects;
    if (!selected) return null;
    return (
        <section className="industrial-workspace-selection" aria-label="运行对象详情">
            <p>
                {selected.status}
                {selected.offline && ` · 通信离线，定位停留在 ${elapsed(selected.lastSeen)}`}
                {selected.issue && ` · ${selected.issue}`}
            </p>
            {selected.issue && (
                <Button
                    size="sm"
                    disabled={disabled || !recoverable || !recovery?.enabled}
                    title={recovery?.reason || '当前会话无权恢复运行信号'}
                    onClick={recover}
                >
                    模拟恢复运行信号
                </Button>
            )}
            {inspector && (
                <>
                    <p>
                        路线：{selected.route?.name || '未分配'} ·{' '}
                        {selected.returning ? '返回进度' : '任务进度'}：
                        {selected.progress === undefined
                            ? '--'
                            : `${Math.round(selected.progress * 100)}%`}{' '}
                        · 巡视目标：{selected.inspectionTarget?.name || '未指定'} · 电量：
                        {selected.battery === undefined ? '--' : `${selected.battery}%`}
                    </p>
                    <Select
                        label={'巡视路线 ' + selected.name}
                        value={
                            inspector.routes.some((item) => item.id === selected.route?.id)
                                ? JSON.stringify(selected.route?.id)
                                : 'choose'
                        }
                        disabled={disabled || !inspector.routes.some((item) => item.enabled)}
                        options={[
                            { value: 'choose', label: '选择实际路线', disabled: true },
                            ...inspector.routes.map((item) => ({
                                value: JSON.stringify(item.id),
                                label: item.name,
                                disabled: !item.enabled
                            }))
                        ]}
                        onValueChange={(value) => {
                            const route = inspector.routes.find(
                                (item) => item.id === JSON.parse(value)
                            );
                            if (route?.enabled) void command(route.command);
                        }}
                    />
                    <div className="industrial-workspace-actions">
                        {Object.entries(inspector.actions).map(([key, action]) => (
                            <Button
                                key={key}
                                size="sm"
                                disabled={disabled || !action.enabled}
                                title={action.reason}
                                onClick={() => {
                                    void command(action.command);
                                }}
                            >
                                {actionLabels[key] || key}
                            </Button>
                        ))}
                    </div>
                </>
            )}
            <ObjectScene
                objects={objects}
                disabled={disabled}
                owner={owner}
                visual={visual}
                switchSource={switchSource}
            />
            <div className="industrial-workspace-actions">
                <Button
                    size="sm"
                    disabled={!objects.allows('task.create')}
                    onClick={() => objects.entry('task.create')}
                >
                    登记目标检查任务
                </Button>
                <Button
                    size="sm"
                    disabled={!objects.allows('observation.create')}
                    onClick={() => objects.entry('observation.create')}
                >
                    填写巡视记录
                </Button>
            </div>
        </section>
    );
}
