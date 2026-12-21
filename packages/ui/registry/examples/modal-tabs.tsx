import { useState } from 'react';
import { Button, Modal, TabBar } from '@w3d/ui';

export function ModalTabsExample() {
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState('resources');
    return <>
        <Button onClick={() => setOpen(true)}>打开资源窗口</Button>
        <Modal open={open} onOpenChange={setOpen} title="资源窗口" footer={<Button onClick={() => setOpen(false)}>完成</Button>}>
            <TabBar label="资源分类" value={tab} onValueChange={setTab} tabs={[
                { key: 'resources', label: '模型资源' },
                { key: 'images', label: '图片资源', badge: 3 }
            ]} />
            <p>{tab === 'resources' ? '由宿主传入模型列表。' : '由宿主传入图片列表。'}</p>
        </Modal>
    </>;
}
