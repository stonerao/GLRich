import { Button } from '@w3d/ui';

export function EventErrorNotice({ message, onClose }: { message: string; onClose(): void }) {
    if (!message) return null;
    return <section className="w3dr-event-error" role="alert" aria-label="事件执行失败">
        <div><strong>事件执行失败</strong><p>{message}</p></div>
        <Button size="sm" variant="ghost" aria-label="关闭事件错误" onClick={onClose}>关闭</Button>
    </section>;
}
