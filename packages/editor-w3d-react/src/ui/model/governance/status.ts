import type { ModelGovernanceState } from '../../../runtime/governance/models.js';

export function modelGovernanceStatus(state: ModelGovernanceState | undefined): string {
    if (!state) return '未诊断';
    if (state.loadState === 'unloaded') return '已按分块释放';
    if (state.loadState === 'loading') return '加载中';
    if (state.loadState === 'error') return '加载失败';
    if (state.hiddenByOrganization.length) return '已按分组停用';
    if (state.culled) return '已按距离隐藏';
    if (state.riskFlags.length) return '存在风险项';
    return state.governanceEnabled ? '治理运行中' : '正常';
}
