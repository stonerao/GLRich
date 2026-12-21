import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { EditorErrorBoundary } from './ErrorBoundary.js';

export const leftPanelTabs = [{ value: 'components', label: '组件' }, { value: 'tree', label: '结构' }, { value: 'assets', label: '资源' }, { value: 'variables', label: '变量' }, { value: 'bim', label: 'BIM' }] as const;
export type LeftPanelTab = typeof leftPanelTabs[number]['value'];
export const normalizeLeftPanelTab = (value: string): LeftPanelTab => leftPanelTabs.find(tab => tab.value === value)?.value || 'components';

export function LeftPanel({ id, expanded, tab, onTabChange, content, resetKey, onError }: { id: string; expanded: boolean; tab: LeftPanelTab; onTabChange(tab: LeftPanelTab): void; content: Record<LeftPanelTab, ReactNode>; resetKey?: unknown; onError?(error: Error): void }) {
    const active = normalizeLeftPanelTab(tab);
    return <aside id={id} className="w3dr-structure" aria-label="三维左侧工作区" style={{ display: expanded ? undefined : 'none' }}>
        {expanded && <EditorErrorBoundary label="左侧面板" resetKey={resetKey} onError={onError}><Tabs value={active} onValueChange={value => onTabChange(normalizeLeftPanelTab(value))} className="w3dr-left-tabs">
            <TabsList aria-label="三维左侧面板">{leftPanelTabs.map(item => <TabsTrigger key={item.value} value={item.value}>{item.label}</TabsTrigger>)}</TabsList>
            {leftPanelTabs.map(item => <TabsContent key={item.value} value={item.value} forceMount hidden={item.value !== active}>{content[item.value]}</TabsContent>)}
        </Tabs></EditorErrorBoundary>}
    </aside>;
}
