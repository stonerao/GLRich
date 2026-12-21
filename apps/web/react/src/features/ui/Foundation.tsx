import { useId, useState } from 'react';
import { FolderOpen, Plus, RefreshCw } from 'lucide-react';
import { Badge, Button, EmptyState, FieldRow, IconButton, Input, Panel, PanelBody, PanelHeader, Switch, TabBar, TableFrame, Toolbar } from '@w3d/ui';

export function FoundationExamples() {
    const id = useId(), [loading, setLoading] = useState(false), [tab, setTab] = useState('all'), [actions, setActions] = useState(0), [name, setName] = useState('能源监控');
    const countAction = () => setActions(value => value + 1);
    return <Panel density="compact" aria-labelledby={id + '-heading'}>
        <PanelHeader title="基础组件与工作区框架" titleId={id + '-heading'} eyebrow="MOGL FOUNDATION"
            actions={<IconButton label="刷新基础样例" variant="ghost" size="sm" disabled={loading} onClick={countAction}><RefreshCw size={14} /></IconButton>} />
        <PanelBody>
            <Toolbar label="基础样例工具栏" start={<Button variant="create" loading={loading} onClick={countAction}><Plus size={14} />创建样例</Button>}
                end={<><label htmlFor={id + '-loading'}>加载状态</label><Switch id={id + '-loading'} checked={loading} onCheckedChange={setLoading} /></>} />
            <div className="ui-example-fields">
                <FieldRow label="样例名称" htmlFor={id + '-name'} required hint="由业务层执行保存。" error={!name.trim() ? '请输入样例名称' : undefined}>
                    <Input id={id + '-name'} required value={name} onChange={event => setName(event.target.value)} />
                </FieldRow>
                <Button block loading={loading} onClick={countAction}>保存基础样例</Button>
                <Button asChild loading={loading}><button onClick={countAction}>组合按钮样例</button></Button>
                <TabBar label="基础样例分类" value={tab} onValueChange={setTab} tabs={[
                    { key: 'all', label: '全部样例' }, { key: 'published', label: '已发布样例' }, { key: 'disabled', label: '禁用样例', disabled: true }
                ]} />
                <TableFrame label="基础样例列表" title="样例列表" actions={<Badge tone="success">已接入</Badge>}>
                    <table style={{ minWidth: 640, width: '100%' }}><thead><tr><th>名称</th><th>状态</th><th>操作次数</th></tr></thead>
                        <tbody><tr><td>{name || '未命名样例'}</td><td><Badge>{tab === 'all' ? '全部' : '已发布'}</Badge></td><td><output aria-label="基础样例操作次数">{actions}</output></td></tr></tbody></table>
                </TableFrame>
                <EmptyState title="暂无更多样例" description="创建后由业务层返回真实记录。" icon={<FolderOpen size={24} />}
                    action={<Button variant="ghost" disabled={loading} onClick={countAction}>添加基础样例</Button>} />
            </div>
        </PanelBody>
    </Panel>;
}
