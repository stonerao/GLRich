import type { TreeOption } from '@w3d/screen-core/blueprint';
import { useParameterOptions } from './parameters/Context';

export function eventOutputGroups(options: TreeOption[]) {
    return options.map((group) => {
        const fields = new Map<string, TreeOption>();
        const collect = (items: TreeOption[]) => {
            for (const field of items) {
                if (field.children?.length) collect(field.children);
                else if (field.value.startsWith('event:') && !fields.has(field.value)) fields.set(field.value, field);
            }
        };
        collect(group.children || []);
        return { label: group.label, value: group.value, fields: [...fields.values()].slice(0, 8) };
    }).filter((group) => group.fields.length > 0);
}

export function EventOutputs() {
    const groups = eventOutputGroups(useParameterOptions());
    return (
        <section className="blueprint-event-outputs" aria-label="事件输出">
            <h4>事件输出</h4>
            {groups.map((group) => (
                <section key={group.value}>
                    <h5>{group.label}</h5>
                    <dl>
                        {group.fields.map((field) => (
                            <div key={field.value}>
                                <dt>{field.label}</dt>
                                <dd><code>{field.value.slice('event:'.length)}</code></dd>
                            </div>
                        ))}
                    </dl>
                </section>
            ))}
            {!groups.length && <p className="muted">当前事件暂无字段，可在后续节点填写参数路径。</p>}
        </section>
    );
}
