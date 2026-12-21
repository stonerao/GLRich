import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bot } from 'lucide-react';
import { Button, Checkbox, ColorField, Dialog, DialogContent, DialogTrigger, FieldRow, FloatingPanel,
    CollapseItem, ColorSwatchList, FontStyleFields, InlineColorPicker, Input, InsetsField, NumericField, PaintPicker, Panel, PanelHeader, SearchSelect, Select, SettingItem, SettingItemBox, Switch, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip, type ColorSwatch, type ColorValue, type FontStyleValue, type InsetsValue } from '@w3d/ui';
import { ThemeColorPicker } from '../settings/colors/Picker';
import { FoundationExamples } from './Foundation';
import { AgentShowcase } from './AgentShowcase';
import { RegistryCatalog } from './RegistryCatalog';
import { ActionExamples, DataExamples, FeedbackExamples, FormExamples, FoundationTokens, NavigationExamples } from './LibraryExamples';

const libraryTabs = [
    { value: 'controls', anchor: 'top', title: '控件与字段' },
    { value: 'catalog', anchor: 'catalog', title: '组件目录' },
    { value: 'compositions', anchor: 'compositions', title: '组合与浮层' },
] as const;

const librarySections = [
    { anchor: 'foundations', tab: 'controls', title: '颜色与排版' },
    { anchor: 'actions', tab: 'controls', title: '操作按钮' },
    { anchor: 'forms', tab: 'controls', title: '输入与选择' },
    { anchor: 'navigation', tab: 'controls', title: '导航与选择' },
    { anchor: 'feedback', tab: 'controls', title: '状态与反馈' },
    { anchor: 'data', tab: 'controls', title: '项目数据列表' },
    { anchor: 'agent', tab: 'compositions', title: 'Agent 任务面板' },
    { anchor: 'catalog', tab: 'catalog', title: '组件目录' },
] as const;

function ScrollToSection({ anchor }: { anchor?: string }) {
    const { key } = useLocation();
    useEffect(() => {
        if (anchor) document.getElementById(anchor)?.scrollIntoView({ block: 'start' });
    }, [anchor, key]);
    return null;
}

export function UILibrary() {
    const { hash, search } = useLocation();
    const navigate = useNavigate();
    const anchor = hash.slice(1);
    const section = librarySections.find(item => item.anchor === anchor);
    const tab = libraryTabs.find(item => item.anchor === anchor);
    const activeTab = section?.tab ?? tab?.value ?? 'controls';
    const visibleAnchor = section || tab ? anchor : undefined;
    const openTab = (value: string) => {
        const next = libraryTabs.find(item => item.value === value);
        if (next) void navigate({ search, hash: '#' + next.anchor }, { preventScrollReset: true });
    };
    const [number, setNumber] = useState<number | null>(320);
    const [color, setColor] = useState('#31c7d5');
    const [inlineColor, setInlineColor] = useState('linear-gradient(45deg, #31c7d580, rgb(10, 20, 30))');
    const [opaqueColor, setOpaqueColor] = useState('rgba(10, 20, 30, 0)');
    const [paint, setPaint] = useState<ColorValue>({ type: 'linear', angle: 0, colorStops: [{ offset: 0, color: '#11223300' }, { offset: .35, color: '#778899' }, { offset: 1, color: '#ffffff' }] });
    const [paintWrites, setPaintWrites] = useState(0);
    const [livePaint, setLivePaint] = useState<ColorValue>('linear-gradient(to top, rgba(1,2,3,0) 0%, #ff00ff 30%, #ffffff 100%)');
    const [inlinePaint, setInlinePaint] = useState<ColorValue>('#334455');
    const [enabled, setEnabled] = useState(true);
    const [expanded, setExpanded] = useState(false);
    const floatingTrigger = useRef<HTMLButtonElement>(null), floatingContent = useRef<HTMLDivElement>(null);
    useEffect(() => {
        floatingContent.current?.closest('section')?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    }, [expanded]);
    const [position, setPosition] = useState({ x: 700, y: 100 });
    const [namedColor, setNamedColor] = useState('#51d6a9');
    const [padding, setPadding] = useState<InsetsValue>([0, 12, 24]);
    const [font, setFont] = useState<FontStyleValue>({ fill: { value: 'rgba(10,20,30,0)', foreign: { zero: 0, flag: false } }, fontSize: { value: 18 }, fontFamily: { value: '自定义字体' }, fontWeight: { value: 400 }, dx: { value: 0, foreign: false }, dy: { value: -2 }, angle: { value: 0 }, foreign: { zero: 0, flag: false } });
    const [fontEnabled, setFontEnabled] = useState(true);
    const [controlledSection, setControlledSection] = useState(false);
    const [referencePage, setReferencePage] = useState('energy');
    return <main id="top" className="ui-library">
        <header className="ui-library-header"><Link to="/glrich/items">← 返回工作台</Link>
            <h1>Mogl UI 组件库</h1><p className="muted">查看原子控件、组合交互和可安装的 Registry 示例。</p>
        </header>
        <div className="ui-library-layout">
            <nav className="ui-library-links" aria-label="组件库章节">{librarySections.map(item => <Link key={item.anchor}
                to={{ search, hash: '#' + item.anchor }} preventScrollReset aria-current={section === item ? 'location' : undefined}>{item.title}</Link>)}</nav>
            <Tabs className="ui-library-content" value={activeTab} onValueChange={openTab} activationMode="manual">
                <TabsList aria-label="示例分组">{libraryTabs.map(item => <TabsTrigger key={item.value} value={item.value}>{item.title}</TabsTrigger>)}</TabsList>
                <TabsContent value="controls"><ScrollToSection anchor={activeTab === 'controls' ? visibleAnchor : undefined} /><div className="ui-library-grid">
                    <FoundationTokens /><ActionExamples /><FormExamples /><NavigationExamples /><FeedbackExamples />
                    <FoundationExamples />
                    <DataExamples />
                    <Panel><PanelHeader title="字体、间距与设置组合" /><div className="ui-example-fields">
                        <CollapseItem name="字体设置样例" expanded header={<Switch aria-label="启用字体样例" checked={fontEnabled} onCheckedChange={setFontEnabled} />}>
                            <SettingItemBox name="文字" alone nameExtra={<small>实时草稿</small>}><FontStyleFields label="样例字体" value={font} valueMode="wrapped" disabled={!fontEnabled} onValueChange={setFont} /></SettingItemBox>
                            <SettingItem name="间距"><InsetsField label="样例间距" value={padding} onValueCommit={setPadding} /></SettingItem>
                        </CollapseItem>
                        <CollapseItem name="默认折叠样例"><p>展开后显示设置内容。</p></CollapseItem>
                        <CollapseItem name="受控折叠样例" open={controlledSection} onOpenChange={setControlledSection}><SettingItem name="固定宽度" width={160}><Input aria-label="固定宽度样例" defaultValue="160 px" /></SettingItem></CollapseItem>
                        <output aria-label="字体设置结果">{JSON.stringify(font)}</output><output aria-label="间距设置结果">{JSON.stringify(padding)}</output>
                    </div></Panel>
                    <Panel><PanelHeader title="具名色板与界面主题" /><div className="ui-example-fields"><ThemeColorPicker />
                        <ColorSwatchList label="具名色板样例" colors={[{ name: '碧空绿', hex: '#51d6a9', pinyin: 'bikonlv', RGB: [81, 214, 169] }, { name: '涧石蓝', hex: '#66a9c9', pinyin: 'jianshilan', RGB: [102, 169, 201] }]} value={namedColor} onValueChange={next => setNamedColor(next.hex)} />
                        <ColorSwatchList label="禁用具名色板" colors={[{ name: '禁用色', hex: '#51d6a9' }]} disabled onValueChange={next => setNamedColor(next.hex)} />
                        <ColorSwatchList<ColorSwatch> label="空具名色板" colors={[]} onValueChange={next => setNamedColor(next.hex)} />
                        <output aria-label="具名色板结果">{namedColor}</output>
                    </div></Panel>
                    <Panel><PanelHeader title="渐变与提交" /><div className="ui-example-fields">
                        <FieldRow label="模态颜色"><PaintPicker label="模态颜色" title="模态颜色" value={paint} mode="full" display="modal" onValueChange={next => { setPaint(next); setPaintWrites(count => count + 1); }} /><output aria-label="模态颜色结果">{JSON.stringify(paint)}</output><output aria-label="模态提交次数">{paintWrites}</output></FieldRow>
                        <FieldRow label="实时颜色"><PaintPicker label="实时颜色" title="实时颜色" value={livePaint} mode="gradient" display="popover" onValueChange={setLivePaint} /><output aria-label="实时颜色结果">{JSON.stringify(livePaint)}</output></FieldRow>
                        <FieldRow label="内嵌颜色"><PaintPicker label="内嵌颜色" value={inlinePaint} mode="full" display="inline" onValueChange={setInlinePaint} /><output aria-label="内嵌颜色结果">{JSON.stringify(inlinePaint)}</output></FieldRow>
                        <FieldRow label="禁用渐变"><PaintPicker label="禁用渐变" value={paint} disabled mode="full" onValueChange={setPaint} /></FieldRow>
                    </div></Panel>
                    <Panel><PanelHeader title="属性输入" /><div className="ui-example-fields">
                        <FieldRow label="名称" htmlFor="example-name"><Input id="example-name" defaultValue="主视角" /></FieldRow>
                        <FieldRow label="宽度" htmlFor="example-width"><NumericField id="example-width" value={number} min={1} unit="px" onValueCommit={setNumber} /></FieldRow>
                        <FieldRow label="主题色"><ColorField label="主题色" value={color} onValueChange={setColor} /></FieldRow>
                        <FieldRow label="内联颜色"><InlineColorPicker label="内联颜色" value={inlineColor} onValueChange={setInlineColor} /><output aria-label="内联颜色结果">{inlineColor}</output></FieldRow>
                        <FieldRow label="不透明颜色"><InlineColorPicker label="不透明颜色" value={opaqueColor} onValueChange={setOpaqueColor} showAlpha={false} size="medium" format="rgb" presets={['#112233', '#ffffff']} /><output aria-label="不透明颜色结果">{opaqueColor}</output></FieldRow>
                        <FieldRow label="禁用颜色"><InlineColorPicker label="禁用颜色" value="#31c7d5" onValueChange={setColor} disabled size="large" /></FieldRow>
                        <FieldRow label="模式"><Select label="模式" defaultValue="edit" options={[{ value: 'edit', label: '编辑模式' }, { value: 'view', label: '查看模式' }]} /></FieldRow>
                        <FieldRow label="参考页面"><SearchSelect label="参考页面" value={referencePage} onValueChange={setReferencePage} options={[{ value: 'energy', label: '能源管理驾驶舱' }, { value: 'equipment', label: '设备运行监控' }, { value: 'regional', label: '区域治理指挥' }, { value: 'maintenance', label: '维护中的页面', disabled: true }]} /></FieldRow>
                        <FieldRow label="显示图层" htmlFor="example-switch"><Switch id="example-switch" checked={enabled} onCheckedChange={setEnabled} /></FieldRow>
                        <FieldRow label="选择对象" htmlFor="example-check"><Checkbox id="example-check" defaultChecked /></FieldRow>
                    </div></Panel>
                </div></TabsContent>
                <TabsContent value="catalog"><ScrollToSection anchor={activeTab === 'catalog' ? visibleAnchor : undefined} /><div id="catalog"><RegistryCatalog /></div></TabsContent>
                <TabsContent value="compositions"><ScrollToSection anchor={activeTab === 'compositions' ? visibleAnchor : undefined} /><div id="compositions" className="ui-example">
                    <Dialog><DialogTrigger asChild><Button>打开对话框</Button></DialogTrigger>
                        <DialogContent title="保存工作区" description="模态焦点、关闭和恢复焦点由 Radix 管理。"><p>对话框内容由业务模块提供。</p></DialogContent></Dialog>
                    <Tooltip content="不会改变画布布局"><Button ref={floatingTrigger} onClick={() => setExpanded(true)}><Bot size={16} />打开浮窗样例</Button></Tooltip>
                    <a href={import.meta.env.BASE_URL + 'r/registry.json'}>组件 Registry</a>
                    <a href={import.meta.env.BASE_URL + 'r/exports.json'}>组件导出索引</a>
                    <a href={import.meta.env.BASE_URL + 'r/contracts.json'}>公开组件类型</a>
                </div><div id="agent"><AgentShowcase /></div></TabsContent>
            </Tabs>
        </div>
        {expanded && <FloatingPanel title="Agent 浮窗交互样例" position={position} onPositionChange={setPosition}
            onMinimize={() => { setExpanded(false); floatingTrigger.current?.focus({ preventScroll: true }); }}><div ref={floatingContent} className="ui-example-fields">
                <p>此处是控件交互样例，支持标题拖动、方向键移动与最小化。</p>
                {Array.from({ length: 16 }, (_, i) => <p key={i}>滚动内容 {i + 1}：滚动只在浮窗内部发生。</p>)}
            </div></FloatingPanel>}
    </main>;
}
