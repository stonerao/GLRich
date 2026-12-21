import {
    cliRuntimeControlChoiceValueSchema, confirmsRuntimeAnalysisAction, sameRuntimeAnalysisChoice,
    type CliRuntimeAnalysisChoice, type CliRuntimeAnalysisState,
} from '@w3d/contracts/schemas';
import { useCliControlAdapter } from '../../../controls/cli-runtime';
import { queryRecordFields, type BIRecordsResult } from './model';
import type { useBIQuery } from './useQuery';

type Query = ReturnType<typeof useBIQuery>;
export type AnalysisControlMark = { value: CliRuntimeAnalysisChoice; label: string; select: () => void };

export function useCliAnalysisControl(componentId: string, componentType: CliRuntimeAnalysisState['componentType'], query: Query, {
    selectRecord, clear, marks = [], selectedMark = null, level, chartFailed = false,
}: {
    selectRecord: (row: BIRecordsResult['rows'][number]) => void;
    clear: () => void;
    marks?: AnalysisControlMark[];
    selectedMark?: CliRuntimeAnalysisChoice | null;
    level?: NonNullable<CliRuntimeAnalysisState['level']> & { move: (depth: number) => void };
    chartFailed?: boolean;
}) {
    const { detail, records, option } = query, table = componentType === 'TablesBasic';
    const source = detail ? records : query.aggregate;
    const order = query.recordOrder[0] ?? null;
    const fields = queryRecordFields(option, table);
    const orderFields = table && records ? fields.filter(field => records.fields.some(item => item.name === field)) : [];
    const rowKey = option.rowKey ?? '';
    const recordChoices = (records?.rows ?? []).flatMap(row => {
        const key = cliRuntimeControlChoiceValueSchema.safeParse(row[rowKey]);
        const entityAvailable = !table || option.selectionMode === 'records' || row[option.fields.entity] != null;
        return key.success && key.data !== null && entityAvailable ? [{
            value: { kind: 'record' as const, key: key.data }, label: String(key.data).slice(0, 250), select: () => selectRecord(row),
        }] : [];
    });
    const actions = detail ? recordChoices : marks;
    const selectedKey = cliRuntimeControlChoiceValueSchema.safeParse(query.selectedRowKey);
    const selected = query.selection && selectedKey.success && selectedKey.data !== null
        ? { kind: 'record' as const, key: selectedKey.data } : selectedMark;
    const loading = detail ? query.recordsLoading : query.aggregateLoading;
    const state: CliRuntimeAnalysisState = {
        componentType, view: detail ? 'records' : 'statistics',
        status: loading ? 'loading' : source && (detail || !chartFailed) ? 'ready' : 'error',
        canShowRecords: Boolean(rowKey && fields.length), asOf: source?.asOf ?? null,
        page: records?.page ?? null, pageCount: records ? Math.max(1, Math.ceil(records.total / records.pageSize)) : null,
        pageSize: records?.pageSize ?? null, order, orderFields, hasSelection: Boolean(query.selection), selected,
        choices: actions.slice(0, 366).map(({ label, value }) => ({ label: label.slice(0, 250), value })),
        choicesTruncated: actions.length > 366,
        ...(level && !detail ? { level: { depth: level.depth, canAscend: level.canAscend, nextDepth: level.nextDepth } } : {}),
    };
    useCliControlAdapter(componentId, {
        state, canInteract: query.interactive, versionKey: query.requestKey,
        apply(command) {
            switch (command.kind) {
                case 'set-analysis-view':
                    if (table || command.view === 'records' && !state.canShowRecords) return 'invalid-choice';
                    if (state.view === command.view) return 'no-change';
                    query.setDetail(command.view === 'records');
                    break;
                case 'set-analysis-page':
                    if (!detail || state.pageCount === null || command.page > state.pageCount) return 'invalid-choice';
                    if (command.page === state.page) return 'no-change';
                    query.setPage(command.page);
                    break;
                case 'set-analysis-order': {
                    const next = command.order;
                    if (!table || !records || next && !orderFields.includes(next.field)) return 'invalid-choice';
                    if (next?.field === order?.field && next?.direction === order?.direction) return 'no-change';
                    query.setRecordOrder(next ? [next] : []);
                    break;
                }
                case 'refresh-analysis':
                    if (query.aggregateLoading || query.recordsLoading) return 'not-interactable';
                    query.refresh();
                    break;
                case 'choose-analysis-value': {
                    const item = actions.find(({ value }) => sameRuntimeAnalysisChoice(value, command.choice));
                    if (!item) return 'invalid-choice';
                    if (sameRuntimeAnalysisChoice(selected, command.choice)) return 'no-change';
                    item.select();
                    break;
                }
                case 'clear-analysis-selection':
                    if (!query.selection) return 'no-change';
                    clear();
                    break;
                case 'move-analysis-level':
                    if (!level || detail) return 'invalid-choice';
                    if (command.depth === level.depth) return 'no-change';
                    if (!(level.canAscend && command.depth === level.depth - 1 || command.depth === level.nextDepth)) return 'invalid-choice';
                    level.move(command.depth);
                    break;
                default: return 'invalid-choice';
            }
            return { waitFor: current => 'canShowRecords' in current && confirmsRuntimeAnalysisAction(command, current) &&
                (command.kind !== 'refresh-analysis' || state.asOf !== current.asOf) };
        },
    });
}
