import { useState, type SyntheticEvent } from 'react';

// 首次展开时挂载，收起后保留输入草稿和异步操作的状态。
export function useDetailsContent() {
    const [mounted, setMounted] = useState(false);
    const onToggle = (event: SyntheticEvent<HTMLDetailsElement>) => {
        if (event.currentTarget.open) setMounted(true);
    };
    return { mounted, onToggle };
}
