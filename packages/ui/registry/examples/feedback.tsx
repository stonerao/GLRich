import { Button, useConfirm, useToast } from '@w3d/ui';

export function FeedbackActions({ onRemove }: { onRemove(): void | Promise<void> }) {
    const confirmation = useConfirm(), toast = useToast();
    const remove = async () => {
        if (!await confirmation.danger('确定删除当前对象？')) return;
        try {
            await onRemove();
            toast.success('对象已删除');
        } catch (reason) {
            toast.error(reason instanceof Error ? reason.message : '删除未完成');
        }
    };
    return <><Button variant="outline" onClick={() => toast.info('可以继续编辑当前工程。')}>显示提示</Button><Button variant="danger" onClick={() => { void remove(); }}>删除对象</Button></>;
}
