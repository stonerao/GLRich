import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger, type TabItem } from '@w3d/ui';

const tabs: TabItem[] = [{ key: 'data', label: '数据' }, { key: 'style', label: '样式' }];

export function AtomicTabsExample() {
    const [tab, setTab] = useState('data');
    return <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="组件设置">{tabs.map(item => <TabsTrigger key={item.key} value={item.key} disabled={item.disabled}>{item.label}</TabsTrigger>)}</TabsList>
        <TabsContent value="data">数据配置由宿主提供。</TabsContent>
        <TabsContent value="style">样式配置由宿主提供。</TabsContent>
    </Tabs>;
}
