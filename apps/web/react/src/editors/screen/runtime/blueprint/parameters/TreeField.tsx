import { useId, useState } from 'react';
import type { TreeOption } from '@w3d/screen-core/blueprint';
import { Button, Checkbox, CommitTextField, Dialog, DialogContent, Input } from '@w3d/ui';
import { filterOptions, optionLeaves, selectedOptionPaths } from './options';
import './style.css';

function Branch({
    option,
    selected,
    choose,
    multiple,
    disabled,
    searching
}: {
    option: TreeOption;
    selected: string[];
    choose: (values: string[]) => void;
    multiple: boolean;
    disabled?: boolean;
    searching: boolean;
}) {
    const [expanded, setExpanded] = useState(false),
        id = useId();
    const descendants = optionLeaves(option.children || []).map((item) => item.value);
    const values = option.disabled ? descendants : [option.value];
    const checked = values.length > 0 && values.every((value) => selected.includes(value));
    return (
        <li className="parameter-tree-item">
            <div className="parameter-tree-line">
                {option.children?.length ? (
                    <Button
                        size="sm"
                        variant="ghost"
                        aria-label={(expanded || searching ? '收起 ' : '展开 ') + option.label}
                        aria-expanded={expanded || searching}
                        aria-controls={id}
                        onClick={() => setExpanded((before) => !before)}
                    >
                        {expanded || searching ? '−' : '+'}
                    </Button>
                ) : (
                    <span className="parameter-tree-spacer" />
                )}
                {multiple && values.length > 0 && (
                    <Checkbox
                        aria-label={'选中 ' + option.label}
                        checked={
                            checked ? true : values.some((value) => selected.includes(value)) ? 'indeterminate' : false
                        }
                        disabled={disabled}
                        onCheckedChange={(value) =>
                            choose(
                                value === true
                                    ? [...new Set([...selected, ...values])]
                                    : selected.filter((item) => !values.includes(item))
                            )
                        }
                    />
                )}
                {option.disabled ? (
                    <span className="parameter-tree-group">{option.label}</span>
                ) : (
                    <Button
                        className="parameter-tree-choice"
                        variant="ghost"
                        aria-pressed={selected.includes(option.value)}
                        disabled={disabled}
                        onClick={() =>
                            choose(
                                multiple
                                    ? selected.includes(option.value)
                                        ? selected.filter((value) => value !== option.value)
                                        : [...selected, option.value]
                                    : [option.value]
                            )
                        }
                    >
                        <span>{option.label}</span>
                        <small>{option.description || option.value}</small>
                    </Button>
                )}
            </div>
            {option.children && (expanded || searching) && (
                <ul id={id}>
                    {option.children.map((child) => (
                        <Branch
                            key={child.value}
                            option={child}
                            selected={selected}
                            choose={choose}
                            multiple={multiple}
                            disabled={disabled}
                            searching={searching}
                        />
                    ))}
                </ul>
            )}
        </li>
    );
}

function Chooser({
    label,
    value,
    options,
    multiple,
    disabled,
    change,
    close
}: {
    label: string;
    value: string;
    options: TreeOption[];
    multiple: boolean;
    disabled?: boolean;
    change: (value: string) => void;
    close: () => void;
}) {
    const [base] = useState(value),
        [selected, setSelected] = useState(() => (multiple ? value.split(',').filter(Boolean) : value ? [value] : [])),
        [query, setQuery] = useState('');
    const filtered = filterOptions(options, query);
    const apply = (values = selected) => {
        if (disabled || value !== base) return;
        change(values.join(','));
        close();
    };
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            <DialogContent
                title={'选择' + label}
                description="可搜索名称、路径和说明，展开分组后选择字段。"
                className="parameter-tree-dialog"
            >
                <Input
                    aria-label={'搜索' + label}
                    placeholder="搜索名称、路径或说明"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                />
                <ul className="parameter-tree" aria-label={label + '可选字段'}>
                    {filtered.map((option) => (
                        <Branch
                            key={option.value}
                            option={option}
                            selected={selected}
                            choose={(values) => {
                                setSelected(values);
                                if (!multiple) apply(values);
                            }}
                            multiple={multiple}
                            disabled={disabled || value !== base}
                            searching={Boolean(query.trim())}
                        />
                    ))}
                </ul>
                {!filtered.length && (
                    <p role="status" className="muted">
                        没有匹配的字段，可返回直接输入路径。
                    </p>
                )}
                {value !== base && (
                    <p role="alert" className="form-error">
                        来源在选择期间已改变，请关闭后重新选择。
                    </p>
                )}
                <footer className="parameter-tree-actions">
                    <span className="muted">{selected.length} 项已选</span>
                    <Button variant="secondary" onClick={close}>
                        取消选择
                    </Button>
                    {multiple && (
                        <Button disabled={disabled || value !== base} onClick={() => apply()}>
                            确认选择
                        </Button>
                    )}
                </footer>
            </DialogContent>
        </Dialog>
    );
}

export function TreeField({
    label,
    value,
    options,
    disabled,
    multiple = false,
    placeholder,
    change
}: {
    label: string;
    value: string;
    options: TreeOption[];
    disabled?: boolean;
    multiple?: boolean;
    placeholder?: string;
    change: (value: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const selected = value.split(',').filter(Boolean),
        paths = selectedOptionPaths(options, selected);
    return (
        <div className="parameter-tree-field">
            <div>
                <CommitTextField
                    label={label}
                    value={value}
                    disabled={disabled}
                    placeholder={placeholder}
                    onValueCommit={change}
                />
                <Button
                    variant="secondary"
                    size="sm"
                    aria-label={'选择' + label}
                    disabled={disabled}
                    onClick={() => setOpen(true)}
                >
                    选择
                </Button>
                <Button
                    variant="ghost"
                    size="sm"
                    aria-label={'清空' + label}
                    disabled={disabled || !value}
                    onClick={() => change('')}
                >
                    清空
                </Button>
            </div>
            {selected.length > 0 && (
                <p
                    className="parameter-tree-selected"
                    title={selected.map((item) => paths.get(item) || item).join('\n')}
                >
                    {selected
                        .slice(0, 2)
                        .map((item) => paths.get(item) || item)
                        .join('，')}
                    {selected.length > 2 && '，共 ' + selected.length + ' 项'}
                </p>
            )}
            {open && (
                <Chooser
                    label={label}
                    value={value}
                    options={options}
                    multiple={multiple}
                    disabled={disabled}
                    change={change}
                    close={() => setOpen(false)}
                />
            )}
        </div>
    );
}
