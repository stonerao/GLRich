import { BookOpen, Boxes, FileText, FolderOpen, Layers, Link2, Puzzle, Route, type LucideIcon } from 'lucide-react';

export interface MenuItem {
    key: string;
    label: string;
    detail?: string;
    icon?: LucideIcon;
    text?: string;
    insert?: string;
    aliases?: string;
    kind?: ComposerChoice['kind'];
    disabled?: boolean;
    children?: MenuItem[];
    onOpen?: () => void;
    run?: () => void;
}

export interface ComposerChoice {
    key: string;
    label: string;
    detail: string;
    kind?: 'skill' | 'plugin';
    select: () => void;
}

export function referenceIcon(key: string) {
    if (key === 'current-route') return Route;
    if (key.startsWith('component:')) return Boxes;
    return key.startsWith('model:') ? FolderOpen : Link2;
}

export function choiceItem(choice: ComposerChoice, run: () => void): MenuItem {
    const plugin = choice.kind === 'plugin';
    return { key: choice.key, label: choice.label, detail: choice.detail.replace(/^(插件|技能|Blender 技能) · /, ''),
        kind: choice.kind, aliases: choice.key, icon: plugin ? Puzzle : BookOpen, run };
}

export function commandOptions(commands: MenuItem[], references: MenuItem[], skills: MenuItem[], plugins: MenuItem[], keyword: string, manual = false) {
    const items = [...commands];
    if (manual) {
        const first = items.filter(item => item.key === 'attach' || item.key === 'data');
        return [...first, ...skills, ...plugins, ...items.filter(item => !first.includes(item) && ['mcp','manage-skills','manage-plugins'].includes(item.key))];
    }
    const categories: MenuItem[] = [];
    if (skills.length) categories.push({ key: 'skills', icon: BookOpen, label: '技能', detail: '选择本轮技能', aliases: 'skills', children: skills });
    if (plugins.length) categories.push({ key: 'plugins', icon: Puzzle, label: '插件', detail: '使用已接入的工具', aliases: 'plugins extensions', children: plugins });
    items.splice(1, 0, ...categories);
    if (references.length) items.push({ key: 'context', icon: Layers, label: '引用上下文', detail: '插入当前路由或编辑器信息', aliases: 'context', children: references });
    if (!keyword) return items;
    const matches = (item: MenuItem) => [item.label, item.aliases, item.detail].some(text => text?.toLowerCase().includes(keyword));
    return [...items.filter(matches), ...[...skills, ...plugins, ...references].filter(matches)];
}

export function nextEnabled(items: MenuItem[], index: number, step: number) {
    for (let n = 0; n < items.length; n++) {
        index = (index + step + items.length) % items.length;
        if (!items[index].disabled) return index;
    }
    return -1;
}

export const defaultIcon = FileText;
