import { useId, type ReactNode } from 'react';
import { Badge, Button, EmptyState, FieldRow, IconButton, Input, Panel, PanelBody, PanelHeader, TabBar, TableFrame, Toolbar } from '@w3d/ui';

export function WorkspaceFrame({ name, saving, tab, onNameChange, onTabChange, save, refresh, children }: {
    name: string; saving: boolean; tab: string; onNameChange: (value: string) => void;
    onTabChange: (value: string) => void; save: () => void; refresh: () => void; children?: ReactNode;
}) {
    const id = useId();
    return <Panel density="compact" aria-labelledby={id + '-title'}>
        <PanelHeader title="工作区" titleId={id + '-title'} eyebrow="MOGL WORKSPACE" actions={<Badge tone="neutral">草稿</Badge>} />
        <PanelBody>
            <Toolbar label="工作区操作" start={<Button variant="create" loading={saving} onClick={save}>保存工作区</Button>}
                end={<IconButton label="刷新工作区" disabled={saving} onClick={refresh}>↻</IconButton>} />
            <FieldRow label="名称" htmlFor={id + '-name'} required><Input id={id + '-name'} required value={name} onChange={event => onNameChange(event.target.value)} /></FieldRow>
            <TabBar label="工作区分类" value={tab} onValueChange={onTabChange} tabs={[{ key: 'all', label: '全部' }, { key: 'published', label: '已发布' }]} />
            <TableFrame title="数据列表">{children || <EmptyState title="暂无数据" description="等待业务层接入数据。" icon="＋" />}</TableFrame>
        </PanelBody>
    </Panel>;
}
