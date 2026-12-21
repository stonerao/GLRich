import { useState } from 'react';
import { Button } from '@w3d/ui';
import { appendAlarmPath } from '../../../runtime/alarms/path.js';
import { alarmValueText } from '../../../runtime/alarms/values.js';

export function JsonPathNode({ value, path = '', label = '根数据', ancestors = [], onPick }: { value: unknown; path?: string; label?: string; ancestors?: object[]; onPick(path: string): void }) {
    const [expanded, setExpanded] = useState(!path), [limit, setLimit] = useState(Array.isArray(value) ? 20 : 50);
    const object = value !== null && typeof value === 'object', cyclic = object && ancestors.includes(value), keys = object && !cyclic ? Object.keys(value) : [], type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
    const sample = cyclic ? '循环引用' : object ? `${keys.length} 项` : value === null ? 'null' : value === undefined ? 'undefined' : alarmValueText(value);
    return <div className="w3dr-json-node"><div className="w3dr-json-row"><Button size="sm" variant="ghost" aria-label={(expanded ? '折叠 ' : '展开 ') + (path || '根数据')} disabled={!keys.length} aria-expanded={keys.length ? expanded : undefined} onClick={() => setExpanded(!expanded)}>{keys.length ? expanded ? '−' : '+' : '·'}</Button><Button size="sm" variant="ghost" className="w3dr-json-key" title={path || '根数据'} onClick={() => onPick(path)}><span>{label}<small className="w3dr-json-path">{path || '根数据'}</small></span></Button><span className="w3dr-property-message">{type}</span><span className="w3dr-json-sample" title={sample}>{sample}</span><Button size="sm" onClick={() => onPick(path)} aria-label={'选择路径 ' + (path || '根数据')}>选择</Button></div>
        {expanded && keys.length > 0 && <div className="w3dr-json-children">{keys.slice(0, limit).map(key => <JsonPathNode key={key} label={key} path={appendAlarmPath(path, Array.isArray(value) && /^\d+$/.test(key) ? Number(key) : key)} value={(value as Record<string, unknown>)[key]} ancestors={[...ancestors, value as object]} onPick={onPick} />)}{keys.length > limit && <Button size="sm" variant="ghost" onClick={() => setLimit(limit + 50)}>显示更多（剩余 {keys.length - limit} 项）</Button>}</div>}
    </div>;
}
