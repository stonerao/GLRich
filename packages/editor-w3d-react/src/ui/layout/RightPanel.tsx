import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { EditorErrorBoundary } from './ErrorBoundary.js';

export const rightPanelTabs = [{ value: 'properties', label: '属性' }, { value: 'events', label: '事件' }, { value: 'data', label: '数据' }, { value: 'bim', label: 'BIM' }, { value: 'scene', label: '设置' }] as const;
export type RightPanelTab = typeof rightPanelTabs[number]['value'];
export const normalizeRightPanelTab = (value: string): RightPanelTab => rightPanelTabs.find(tab => tab.value === value)?.value || 'properties';

export function RightPanel({ id, expanded, covered, header, tab, onTabChange, content, resetKey, onError }: { id: string; expanded: boolean; covered?: boolean; header?: ReactNode; tab: RightPanelTab; onTabChange(tab: RightPanelTab): void; content: Record<RightPanelTab, ReactNode>; resetKey?: unknown; onError?(error: Error): void }) {
    const active = normalizeRightPanelTab(tab);
    return <aside id={id} className="w3dr-inspector" aria-label="三维检查器" style={{ display: expanded && !covered ? undefined : 'none' }}>
        {expanded && <EditorErrorBoundary label="右侧面板" resetKey={resetKey} onError={onError}><Tabs value={active} onValueChange={value => onTabChange(normalizeRightPanelTab(value))} className="w3dr-right-tabs">
            {header || <div className="w3dr-inspector-heading"><span>检查器</span><strong>{rightPanelTabs.find(item => item.value === active)?.label}</strong></div>}
            <TabsList aria-label="三维右侧面板">{rightPanelTabs.map(item => <TabsTrigger key={item.value} value={item.value}>{item.label}</TabsTrigger>)}</TabsList>
            {rightPanelTabs.map(item => <TabsContent key={item.value} value={item.value} forceMount hidden={item.value !== active} className={item.value === 'data' ? 'w3dr-inspector-body w3dr-inspector-data' : 'w3dr-inspector-body'}>{content[item.value]}</TabsContent>)}
        </Tabs></EditorErrorBoundary>}
    </aside>;
}
