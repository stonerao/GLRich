import { Button, Tooltip } from '@w3d/ui';

export function SaveAction({ dirty, saving, save }: { dirty: boolean; saving: boolean; save: () => void }) {
    return <Tooltip content="保存当前页面"><Button variant="primary" loading={saving} disabled={!dirty} onClick={save}>
        {saving ? '保存中' : '保存'}
    </Button></Tooltip>;
}
