import { Button } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import { modelGovernance } from '../../runtime/governance/config.js';
import { modelGovernanceStatus } from '../model/governance/status.js';
import type { GovernanceModelRow } from './data.js';

const format = (value: number | null) => value === null ? '暂无数据' : value.toLocaleString('zh-CN');
const dimensions: Record<string, string> = { zone: '区域', floor: '楼层', chunk: '分块' };
export function GovernanceModels({ rows, onlyRisk, onSelect, onApply }: { rows: GovernanceModelRow[]; onlyRisk: boolean; onSelect(id: string): void; onApply(id: string, patch: Config, label: string): void }) {
    const visibleRows = rows.filter(row => !onlyRisk || row.diagnostic?.riskFlags.length || row.diagnostic?.hiddenByOrganization.length);
    return <div className="w3dr-governance-models">{visibleRows.map(({ key, id, name, component, diagnostic, organization, suggestions, sourceChunk, prefetched }) => {
        const config = component ? modelGovernance(component.config.largeScene) : null;
        return <article key={key} aria-label={`模型诊断 ${name}`}><header><strong>{name}{component?.locked ? ' · 已锁定' : ''}</strong>{component && <Button size="sm" onClick={() => onSelect(id)}>选中模型</Button>}</header>
            <p>{diagnostic ? `${diagnostic.meshCount} Mesh · ${format(diagnostic.triangles)} Tri · ${diagnostic.distanceText} · 显示 ${diagnostic.activeMeshCount}/${diagnostic.meshCount}` : '等待模型诊断'}</p>
            <p>{prefetched ? '已预取 · ' : ''}{modelGovernanceStatus(diagnostic)}</p>
            <p>{sourceChunk ? `清单分片 · 来源 ${sourceChunk} · ` : ''}顶点 {format(diagnostic?.vertices ?? null)} · 边界 {diagnostic?.bounds ? `${diagnostic.bounds.toFixed(1)}m` : '暂无数据'}{config?.distanceCulling.enabled ? ` · 裁剪阈值 ${config.distanceCulling.maxVisibleDistance}m` : ''}{config?.lod.enabled ? ` · LOD ${{ high: '高精度', medium: '中精度', low: '低精度' }[diagnostic?.level || 'high']}` : ''}</p>
            <p>{([['zone', '区域'], ['floor', '楼层'], ['chunk', '分块']] as const).filter(([key]) => organization[key]).map(([key, label]) => `${label} ${organization[key]}`).join(' · ')}</p>
            {diagnostic?.hiddenByOrganization.map(key => <span className="w3dr-governance-risk" key={key}>{dimensions[key] || key} 已停用</span>)}
            {diagnostic?.riskFlags.map(flag => <span className="w3dr-governance-risk" key={flag}>{flag}</span>)}
            {component && <div className="w3dr-governance-actions">{suggestions.map(suggestion => <Button size="sm" key={suggestion.id} disabled={component.locked} onClick={() => onApply(id, suggestion.patch, suggestion.label)}>{suggestion.label}</Button>)}</div>}
        </article>;
    })}{!visibleRows.length && <p className="w3dr-property-message">当前没有可展示的模型诊断数据。</p>}</div>;
}
