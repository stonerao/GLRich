import { useMemo, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, Input, Select } from '@w3d/ui';
import { IconGlyph } from './Glyph';
import groups from './groups.json';

export function IconPicker({
    value,
    color = '#7db7ff',
    disabled,
    choose
}: {
    value: string;
    color?: string;
    disabled?: boolean;
    choose: (icon: string) => void;
}) {
    const [open, setOpen] = useState(false),
        [query, setQuery] = useState(''),
        [category, setCategory] = useState('all'),
        [page, setPage] = useState(0);
    const selection = useRef(choose);
    const matches = useMemo(
        () =>
            groups
                .filter((group) => category === 'all' || group.key === category)
                .flatMap((group) => group.icons)
                .filter((item) =>
                    (item.title + ' ' + item.icon)
                        .toLowerCase()
                        .includes(query.trim().toLowerCase())
                ),
        [query, category]
    );
    const index = Math.min(page, Math.max(0, Math.ceil(matches.length / 48) - 1));
    return (
        <>
            <Button
                size="sm"
                disabled={disabled}
                onClick={() => {
                    selection.current = choose;
                    setOpen(true);
                }}
            >
                选择图标
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent
                    title="选择图标"
                    description="按名称搜索，点击图标确认选择。"
                    className="screen-icon-picker"
                >
                    <div className="screen-icon-picker-tools">
                        <Input
                            aria-label="搜索图标"
                            placeholder="搜索图标名称"
                            value={query}
                            onChange={(event) => {
                                setQuery(event.target.value);
                                setPage(0);
                            }}
                        />
                        <Select
                            label="图标分组"
                            value={category}
                            options={[
                                { value: 'all', label: '全部' },
                                ...groups.map((group) => ({ value: group.key, label: group.label }))
                            ]}
                            onValueChange={(value) => {
                                setCategory(value);
                                setPage(0);
                            }}
                        />
                    </div>
                    <p role="status">{matches.length} 个图标</p>
                    <div className="screen-icon-grid">
                        {matches.slice(index * 48, (index + 1) * 48).map((item) => (
                            <Button
                                key={item.icon}
                                className="screen-icon-choice"
                                variant="ghost"
                                aria-pressed={value === item.icon}
                                aria-label={'选择图标 ' + item.icon}
                                title={item.icon}
                                onClick={() => {
                                    selection.current(item.icon);
                                    setOpen(false);
                                }}
                            >
                                <IconGlyph icon={item.icon} color={color} size={24} />
                                <span>{item.title}</span>
                            </Button>
                        ))}
                    </div>
                    {!matches.length && <p role="status">没有匹配的图标</p>}
                    <div className="screen-icon-picker-paging">
                        <Button size="sm" disabled={index === 0} onClick={() => setPage(index - 1)}>
                            上一页图标
                        </Button>
                        <span>
                            {matches.length ? index + 1 : 0} / {Math.ceil(matches.length / 48)}
                        </span>
                        <Button
                            size="sm"
                            disabled={(index + 1) * 48 >= matches.length}
                            onClick={() => setPage(index + 1)}
                        >
                            下一页图标
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
