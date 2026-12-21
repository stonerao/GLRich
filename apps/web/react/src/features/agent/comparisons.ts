import type { AgentRunResponse } from '../../api/agent/types';
import { comparisonFromUserInput, type ComparisonMode } from '../../editors/screen/tables/basic/comparison';
import { describeCompoundRule, parseCompoundUserRule } from '../../editors/screen/tables/basic/compound-user-rule';
import type { BasicRowRuleKind } from '../../editors/screen/tables/basic/row-rule';

export function tableComparisons(run: AgentRunResponse) {
    const comparisons = new Map<string, { message: string; error: boolean }>();
    for (const step of run.plan?.steps || []) {
        const mode = step.input.mode;
        if (step.toolName === 'chart.set_table_compound_row_rule') {
            try {
                if (typeof step.input.target !== 'string' || !step.input.target.trim() || step.input.target.trim().length > 128) throw Error('请明确目标表格。');
                const kind = step.input.kind as BasicRowRuleKind, rule = parseCompoundUserRule(run.input, kind, step.input.fields);
                comparisons.set(step.key, { message: `${step.input.target}：${describeCompoundRule(rule)} 时${kind === 'selection' ? '禁止选择' : '允许展开'}（取自用户原话）`, error: false });
            } catch (reason) { comparisons.set(step.key, { message: reason instanceof Error ? reason.message : '无法确定组合行条件。', error: true }); }
            continue;
        }
        if (step.toolName !== 'chart.set_table_row_rule' || mode !== 'equal' && mode !== 'not-equal') continue;
        try { comparisons.set(step.key, { message: `严格${mode === 'equal' ? '等于' : '不等于'} ${JSON.stringify(comparisonFromUserInput(run.input, mode as ComparisonMode))}（取自用户原话）`, error: false }); }
        catch (reason) { comparisons.set(step.key, { message: reason instanceof Error ? reason.message : '无法确定比较值。', error: true }); }
    }
    return comparisons;
}
