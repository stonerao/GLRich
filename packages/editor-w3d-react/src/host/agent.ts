export interface W3DAgentCommandOptions {
    autoExecute?: boolean;
    requireConfirmation?: boolean;
    modelId?: string;
    attachmentIds?: string[];
}
export interface W3DAgentCommandResult {
    success: boolean;
    message: string;
    pending: boolean;
    completed?: boolean;
    cancelled?: boolean;
    runId?: string;
    status?: string;
}
export type W3DAgentCommandHandler = (text: string, options?: W3DAgentCommandOptions) => Promise<W3DAgentCommandResult>;
