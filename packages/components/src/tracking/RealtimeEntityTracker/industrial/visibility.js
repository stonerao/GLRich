/** 临时显示覆盖与源实体数据分离；恢复只移除仍属于指定 owner 的写入。 */
export class EntityVisibility {
    constructor(ids) {
        this.ids = ids;
        this.filter = null;
        this.filterOwner = null;
        this.filterPrevious = null;
        this.overrides = new Map();
        this.revision = 0;
    }

    owner(options, fallback) {
        const owner = options?.owner ?? fallback;
        if (typeof owner !== 'string' || !owner.trim()) throw new Error('显示覆盖需要有效 owner');
        return owner;
    }

    assertId(id) {
        if (typeof id !== 'string' || !this.ids().includes(id)) throw new Error('显示引用不属于当前工业实体集合');
    }

    setVisibleEntities(ids, options = {}) {
        if (ids !== null && (!Array.isArray(ids) || ids.some(id => typeof id !== 'string'))) throw new Error('显示筛选必须是实际 ID 数组或 null');
        ids?.forEach(id => this.assertId(id));
        const owner = this.owner(options, 'filter');
        const next = ids === null ? null : new Set(ids);
        if (this.filterOwner === owner && (next === null && this.filter === null || next && this.filter && next.size === this.filter.size && [...next].every(id => this.filter.has(id)))) return false;
        if (this.filterOwner !== owner) this.filterPrevious = this.filterOwner === null ? null : { ids: this.filter, owner: this.filterOwner, previous: this.filterPrevious };
        this.filter = next; this.filterOwner = owner; this.revision++;
        return true;
    }

    setEntityVisible(id, visible, options = {}) {
        this.assertId(id);
        if (typeof visible !== 'boolean') throw new Error('实体显示状态必须是 boolean');
        const owner = this.owner(options, 'manual'), current = this.overrides.get(id);
        if (current?.owner === owner && current.visible === visible) return false;
        this.overrides.set(id, { id, visible, owner, revision: ++this.revision, previous: current?.owner === owner ? current.previous : current || null });
        return true;
    }

    restore(owner) {
        this.owner({ owner }, 'manual');
        let changed = false;
        // 移除被覆盖的旧 owner，避免晚来的恢复重新激活已停止的隔离；当前人工层保持不变。
        const removeOwner = entry => {
            if (!entry) return null;
            const previous = removeOwner(entry.previous);
            if (entry.owner === owner) { changed = true; return previous; }
            return previous === entry.previous ? entry : { ...entry, previous };
        };
        for (const [id, entry] of this.overrides) {
            const next = removeOwner(entry);
            if (next) this.overrides.set(id, next);
            else this.overrides.delete(id);
        }
        const nextFilter = removeOwner(this.filterOwner === null ? null : { ids: this.filter, owner: this.filterOwner, previous: this.filterPrevious });
        this.filter = nextFilter?.ids ?? null; this.filterOwner = nextFilter?.owner ?? null; this.filterPrevious = nextFilter?.previous ?? null;
        if (changed) this.revision++;
        return changed;
    }

    factors(id) { return { filtered: this.filter !== null && !this.filter.has(id), manualVisible: this.overrides.get(id)?.visible !== false }; }
    allows(id) { const state = this.factors(id); return !state.filtered && state.manualVisible; }
    snapshot(entities) {
        return { revision: this.revision, filterIds: this.filter === null ? null : [...this.filter], filterOwner: this.filterOwner,
            overrides: [...this.overrides.values()].map(({ id, visible, owner, revision }) => ({ id, visible, owner, revision })),
            entities: entities.map(entity => ({ ...entity, ...this.factors(entity.id) })) };
    }
    dispose() { this.filter = null; this.filterOwner = null; this.filterPrevious = null; this.overrides.clear(); this.ids = () => []; }
}

export const entityVisibilityMethods = [
    { name: 'setVisibleEntities', title: '临时显示实际实体集合（空数组隐藏全部，null 恢复筛选）', params: [{ name: 'ids', type: 'array', nullable: true, required: true }, { name: 'options', type: 'object' }] },
    { name: 'setEntityVisible', title: '临时设置实体显隐并记录所有权', params: [{ name: 'ref', type: 'string', required: true }, { name: 'visible', type: 'boolean', required: true }, { name: 'options', type: 'object' }] },
    { name: 'getVisibilityState', title: '读取实际显示结果与临时覆盖所有权' },
    { name: 'restoreVisibility', title: '只恢复指定 owner 仍持有的显示覆盖', params: [{ name: 'owner', type: 'string', required: true }] }
];
