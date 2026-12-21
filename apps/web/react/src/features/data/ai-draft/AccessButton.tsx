import type { AccessDefinition, DbSource, FileSource } from '../../../api/data-access';
import { effectiveAccessMode } from '../access/pipeline/document';
import { accessDraftTables, accessHttpDraft, accessSqlDraft, accessTableDraft } from './access';
import { DataDraftButton } from './Dialog';
import { accessPipelineDraft, pipelineDraftContext } from './pipeline';

export function AccessDraftButton({ model, databases, files, disabled, apply }: {
    model: AccessDefinition; databases: DbSource[]; files: FileSource[]; disabled: boolean;
    apply: (patch: Partial<AccessDefinition>) => void;
}) {
    const accessMode = effectiveAccessMode(model);
    const mode = accessMode === 'pipeline' ? 'pipeline' : model.sourceType === 'http' ? 'http' : accessMode;
    const missingSource = (mode === 'table' || mode === 'sql') && !(model.sourceType === 'db' ? model.dbCode : model.fileSourceId);
    const blueprint = model.blueprintData;
    return <DataDraftButton mode={mode} identity={JSON.stringify(model)} disabled={disabled || Boolean(missingSource || blueprint?.cliQueryAuthority || blueprint?.cliEndpoint)}
        context={async (signal, input) => {
            if (mode === 'http') return undefined;
            if (mode === 'pipeline') return pipelineDraftContext(model, databases, files, input, signal);
            return {
                dialect: model.sourceType === 'db' ? databases.find(item => item.dbCode === model.dbCode)?.dbType : 'mysql',
                tables: await accessDraftTables(model, input, signal),
                parameters: (model.inputParams || []).map(item => item.name).filter(Boolean).slice(0, 100),
            };
        }} prepare={(result, _signal, context) => {
            switch (result.kind) {
                case 'http': return accessHttpDraft(model, result.document);
                case 'sql': return accessSqlDraft(model, result);
                case 'table': return accessTableDraft(model, result, context?.tables);
                case 'pipeline': return accessPipelineDraft(model, result, context, databases, files);
                default: throw Error('AI 未返回当前接入模式的配置');
            }
        }} apply={apply} />;
}
