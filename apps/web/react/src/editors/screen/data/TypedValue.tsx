import { Select, ValueField } from '@w3d/ui';

const typeOf = (value: unknown) => value === null ? 'null' : typeof value === 'object' ? 'object' : typeof value;
const types = [{ value: 'string', label: '文本' }, { value: 'number', label: '数字' }, { value: 'boolean', label: '布尔' }, { value: 'null', label: '空值' }, { value: 'object', label: '结构' }];
const initial = (type: string) => type === 'number' ? 0 : type === 'boolean' ? false : type === 'null' ? null : '';

export function TypedValue({ label, value, change }: { label: string; value: unknown; change: (value: unknown) => void }) {
    const type = typeOf(value);
    return <><Select label={label + '类型'} value={type === 'undefined' ? 'null' : type} options={types.filter(item => item.value !== 'object' || type === 'object')}
        onValueChange={next => change(initial(next))} />
        {type === 'object' ? <span className="muted" title={JSON.stringify(value)}>{Array.isArray(value) ? '数组' : '对象'} · 在高级配置中编辑</span> : type === 'null' || type === 'undefined' ? <span className="muted">null</span> :
            <ValueField definition={{ label, kind: type === 'number' ? 'number' : type === 'boolean' ? 'boolean' : 'text' }} value={value} onValueCommit={change} />}</>;
}
