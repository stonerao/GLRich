import { createDataAccessCatalog, DATA_ACCESS_SOURCE_GROUPS } from '@w3d/model';
import type { DataAccessCatalogItem } from '../../../../runtime/data/preview.js';

export function accessCatalogView(rows: DataAccessCatalogItem[], componentType: string, property: string, selected: string, keyword: string, filter: string) {
    const catalog = createDataAccessCatalog(() => componentType);
    const searched = rows.filter(row => catalog.matchesDataAccessSearch(row, keyword)).map(access => ({
        access, sourceType: catalog.normalizeDataAccessSourceType(access), selected: access.accessCode === selected,
        ...catalog.getDataAccessCompatibilityInfo(access, property)
    }));
    const filters = [{ value: 'all', label: `全部（${searched.length}）` }, ...DATA_ACCESS_SOURCE_GROUPS.map(group => ({
        value: group.value, label: `${group.label}（${searched.filter(node => node.sourceType === group.value).length}）`
    }))];
    const groups = DATA_ACCESS_SOURCE_GROUPS.filter(group => filter === 'all' || group.value === filter).map(group => ({
        ...group, items: catalog.sortDataAccessNodes(searched.filter(node => node.sourceType === group.value))
    })).filter(group => group.items.length);
    return { catalog, filters, groups, total: groups.reduce((total, group) => total + group.items.length, 0), guide: catalog.getCurrentComponentDataAccessGuide(property),
        recommended: rows.filter(row => catalog.getDataAccessCompatibilityInfo(row, property).recommended).slice(0, 3).map(row => row.accessName || row.accessCode) };
}
