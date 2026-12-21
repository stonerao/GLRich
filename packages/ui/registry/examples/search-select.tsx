import { useState } from 'react';
import { FieldRow, SearchSelect } from '@w3d/ui';

export default function SearchSelectExample() {
    const [value, setValue] = useState('energy');
    return <FieldRow label="参考页面"><SearchSelect label="参考页面" value={value} onValueChange={setValue}
        options={[{ value: 'energy', label: '能源管理驾驶舱' }, { value: 'equipment', label: '设备运行监控' }, { value: 'regional', label: '区域治理指挥' }, { value: 'maintenance', label: '维护中的页面', disabled: true }]} /></FieldRow>;
}
