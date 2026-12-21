import { useState } from 'react';
import { CollapseItem, FontStyleFields, InsetsField, SettingItem, SettingItemBox, Switch, type FontStyleValue, type InsetsValue } from '@w3d/ui';

export default function SettingFieldsExample() {
    const [padding, setPadding] = useState<InsetsValue>([0, 12, 24]);
    const [style, setStyle] = useState<FontStyleValue>({ fill: { value: 'rgba(10,20,30,0)', foreign: false }, fontSize: { value: 18 }, fontFamily: { value: 'SimSun' }, fontWeight: { value: 400 }, dx: { value: 0 }, angle: { value: 0 } });
    const [visible, setVisible] = useState(true);
    return <CollapseItem name="文字与间距" expanded header={<Switch aria-label="启用文字" checked={visible} onCheckedChange={setVisible} />}>
        <SettingItemBox name="文字" alone><FontStyleFields value={style} valueMode="wrapped" label="示例文字" disabled={!visible} onValueChange={setStyle} /></SettingItemBox>
        <SettingItem name="间距"><InsetsField label="示例间距" value={padding} onValueCommit={setPadding} /></SettingItem>
    </CollapseItem>;
}
