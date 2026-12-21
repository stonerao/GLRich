/**
 * 工作区筛选只解释固定配置，不产生实体、坐标或演示值。
 * @template {{id:string,name:string,area?:unknown,state?:unknown,kind?:unknown,issue?:unknown,offline?:unknown}} T
 * @param {T[]} entities
 * @param {{source?: Record<string, any>}} process
 * @param {{feature?:string,keyword?:string,area?:string,state?:string,onlyIssues?:boolean,entityIds?:string[],hiddenIds?:string[],favorites?:string[]}} query
 * @returns {T[]}
 */
export function filterBusinessEntities(entities, process, query = {}) {
    const rule = process.source?.featureFilters?.[query.feature] || {};
    return entities.filter(entity => {
        if (query.hiddenIds?.includes(entity.id)) return false;
        if (query.keyword && !`${entity.name} ${entity.id}`.toLowerCase().includes(query.keyword.toLowerCase())) return false;
        if (query.area && entity.area !== query.area) return false;
        if (query.state && entity.state !== query.state) return false;
        if (query.onlyIssues && !entity.issue && !entity.offline) return false;
        if (query.entityIds?.length && !query.entityIds.includes(entity.id)) return false;
        if (query.feature === 'favorites' && !query.favorites?.includes(entity.id)) return false;
        if (rule.includeIds && !rule.includeIds.includes(entity.id)) return false;
        if (rule.excludeIds?.includes(entity.id)) return false;
        if (rule.kind && entity.kind !== rule.kind) return false;
        return true;
    });
}
