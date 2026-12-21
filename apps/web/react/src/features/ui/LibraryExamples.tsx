import { useId, useState, type ReactNode } from 'react';
import { Ellipsis, Plus, Redo2, Undo2 } from 'lucide-react';
import { Badge, Button, Checkbox, EmptyState, FormField, IconButton, Input, Menu, MenuContent, MenuItem,
    MenuTrigger, Panel, PanelBody, RadioGroup, Select, Switch, TableFrame, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, Toolbar } from '@w3d/ui';

function ExampleSection({ id, title, className, children }: { id: string; title: string; className?: string; children: ReactNode }) {
    const heading = id + '-heading';
    return <Panel id={id} aria-labelledby={heading} className={className}>
        <header className="ui-library-section-header"><h2 id={heading}>{title}</h2></header>
        <PanelBody className="ui-library-section-body">{children}</PanelBody>
    </Panel>;
}

const colors = [
    ['画布', '--mogl-bg'], ['面板', '--mogl-surface'], ['抬升表面', '--mogl-surface-raised'], ['悬停', '--mogl-surface-hover'],
    ['边框', '--mogl-border'], ['文字', '--mogl-text'], ['辅助文字', '--mogl-text-muted'], ['强调', '--mogl-accent'],
    ['警告', '--mogl-warning'], ['危险', '--mogl-danger'],
];

export function FoundationTokens() {
    return <ExampleSection id="foundations" title="颜色与排版">
        <ul className="ui-library-swatches">{colors.map(([label, token]) => <li key={token}>
            <span aria-hidden="true" style={{ backgroundColor: `var(${token})` }} /><div>{label}<code>{token}</code></div>
        </li>)}</ul>
        <dl className="ui-library-type-samples">
            <div><dt>页面标题</dt><dd className="ui-library-display-sample">工作空间</dd></div>
            <div><dt>分区标题</dt><dd className="ui-library-heading-sample">项目与编辑器</dd></div>
            <div><dt>正文</dt><dd>选择场景中的对象，查看和调整它的属性。</dd></div>
            <div><dt>辅助文字</dt><dd className="muted">上次保存于 14:32</dd></div>
        </dl>
    </ExampleSection>;
}

const actions = [
    { label: '新建项目', variant: 'create' }, { label: '保存更改', variant: 'primary' }, { label: '预览', variant: 'secondary' },
    { label: '取消', variant: 'ghost' }, { label: '删除项目', variant: 'danger' },
] as const;

export function ActionExamples() {
    const [lastAction, setLastAction] = useState('');
    return <ExampleSection id="actions" title="操作按钮">
        <div className="ui-library-inline">{actions.map(({ label, variant }) => <Button key={label} variant={variant} onClick={() => setLastAction(label)}>
            {variant === 'create' && <Plus size={14} />}{label}
        </Button>)}<Button loading>处理中</Button><Button disabled>不可用</Button></div>
        <Toolbar label="编辑器操作示例" start={<><IconButton label="撤销" variant="ghost" size="sm" onClick={() => setLastAction('撤销')}><Undo2 size={15} /></IconButton>
            <IconButton label="重做" variant="ghost" size="sm" onClick={() => setLastAction('重做')}><Redo2 size={15} /></IconButton></>}
            end={<Button size="sm" onClick={() => setLastAction('发布')}>发布</Button>} />
        <p className="ui-library-demo-result"><span className="muted">示例操作</span> <output role="status">{lastAction}</output></p>
    </ExampleSection>;
}

export function FormExamples() {
    const [version, setVersion] = useState('draft/latest');
    return <ExampleSection id="forms" title="输入与选择">
        <div className="ui-library-form">
            <FormField label="项目名称">{props => <Input {...props} defaultValue="智慧园区态势中心" maxLength={40} />}</FormField>
            <FormField label="项目类型">{props => <Select {...props} label="项目类型" defaultValue="screen" options={[
                { value: 'screen', label: '可视化大屏' }, { value: 'w3d', label: 'W3D 场景' }, { value: 'data', label: '数据项目' },
            ]} />}</FormField>
            <FormField label="数据源">{props => <Input {...props} placeholder="输入 HTTP 或 WebSocket 地址" />}</FormField>
            <FormField label="版本名称" error={version.includes('/') ? '名称不能包含“/”' : undefined}>{props => <Input {...props} value={version} onChange={event => setVersion(event.target.value)} />}</FormField>
            <div className="ui-library-wide"><FormField label="描述">{props => <Textarea {...props} rows={2} defaultValue="展示园区运行概况与告警信息。" />}</FormField></div>
        </div>
        <div className="ui-library-inline"><label className="ui-library-inline"><Switch defaultChecked />自动保存</label><label className="ui-library-inline"><Checkbox />保存为模板</label></div>
    </ExampleSection>;
}

const propertyTabs = [
    { value: 'base', label: '基础属性', description: '名称、可见性与锁定。' },
    { value: 'data', label: '数据绑定', description: '来源、字段映射与刷新方式。' },
    { value: 'event', label: '交互事件', description: '配置点击、选中和页面联动。' },
];
const scopes = [{ value: 'all', label: '全部' }, { value: 'mine', label: '我创建的' }, { value: 'shared', label: '与我共享' }];

export function NavigationExamples() {
    const [scope, setScope] = useState('all');
    return <ExampleSection id="navigation" title="导航与选择">
        <Tabs defaultValue="base"><TabsList aria-label="编辑器属性导航">{propertyTabs.map(({ value, label }) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}</TabsList>
            {propertyTabs.map(({ value, description }) => <TabsContent key={value} value={value}><p>{description}</p></TabsContent>)}
        </Tabs>
        <RadioGroup label="项目范围选择" value={scope} options={scopes} onValueChange={setScope} />
        <nav aria-label="项目路径示例"><ol className="ui-library-breadcrumb"><li>项目</li><li>智慧园区态势中心</li><li aria-current="page">运行总览</li></ol></nav>
    </ExampleSection>;
}

const statuses = [
    { label: '已发布', detail: '线上版本与当前内容一致', tone: 'success' },
    { label: '草稿', detail: '存在未保存修改', tone: 'warning' },
    { label: '错误', detail: '数据连接失败', tone: 'danger' },
    { label: '处理中', detail: '正在生成预览', tone: 'neutral' },
] as const;

export function FeedbackExamples() {
    const [connected, setConnected] = useState(false);
    const statusId = useId();
    return <ExampleSection id="feedback" title="状态与反馈">
        <ul className="ui-library-statuses">{statuses.map(({ label, detail, tone }) => <li key={label}><span>{detail}</span><Badge tone={tone}>{label}</Badge></li>)}</ul>
        {connected ? <div className="ui-library-inline"><Badge tone="success" role="status" id={statusId}>样例数据源已连接</Badge>
            <Button size="sm" aria-describedby={statusId} onClick={() => setConnected(false)}>重置样例</Button></div> :
            <EmptyState title="暂无可用数据" description="连接数据源后可查看数据。" action={<Button size="sm" variant="create" onClick={() => setConnected(true)}>连接样例数据源</Button>} />}
    </ExampleSection>;
}

const projects = [
    { id: 'PRJ-2841', name: '智慧园区态势中心', type: '可视化大屏', status: '已发布', tone: 'success', time: '今天 14:32', owner: '园区运维' },
    { id: 'PRJ-2817', name: '工厂三维巡检', type: 'W3D 场景', status: '草稿', tone: 'warning', time: '昨天 18:09', owner: '设备组' },
    { id: 'PRJ-2766', name: '城市管网监测', type: '数据项目', status: '异常', tone: 'danger', time: '8 月 20 日', owner: '协作组' },
] as const;
const filters = [{ value: 'all', label: '全部状态' }, ...projects.map(project => ({ value: project.tone, label: project.status }))];

export function DataExamples() {
    const [filter, setFilter] = useState('all');
    const [selected, setSelected] = useState<(typeof projects)[number] | null>(null);
    const visible = filter === 'all' ? projects : projects.filter(project => project.tone === filter);
    return <ExampleSection id="data" title="项目数据列表" className="ui-library-wide">
        <TableFrame label="最近项目数据表" title="最近项目" actions={<Select label="筛选样例项目状态" value={filter} options={filters} onValueChange={value => { setFilter(value); setSelected(null); }} />}>
            <table className="ui-library-table"><thead><tr>{['项目', '类型', '状态', '修改时间', '负责人', '操作'].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
                <tbody>{visible.map(project => <tr key={project.id}><th scope="row">{project.name}<small>{project.id}</small></th><td>{project.type}</td>
                    <td><Badge tone={project.tone}>{project.status}</Badge></td><td>{project.time}</td><td>{project.owner}</td><td>
                        <Menu><MenuTrigger asChild><IconButton label={project.name + '的操作'} size="sm" variant="ghost"><Ellipsis size={16} /></IconButton></MenuTrigger>
                            <MenuContent align="end"><MenuItem onSelect={() => setSelected(project)}>查看状态</MenuItem></MenuContent></Menu>
                    </td></tr>)}</tbody>
            </table>
        </TableFrame>
        {selected && <p role="status">{selected.name} · {selected.status}</p>}
    </ExampleSection>;
}
