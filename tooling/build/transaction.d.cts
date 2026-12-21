interface BuildTransaction {
    id: string;
    pid: number;
    startedAt: number;
    finishedAt?: number;
    status: 'running' | 'complete' | 'failed';
    roots: string[];
    manifest: string;
    file: string;
}
export function beginTransaction(roots: string[]): { finish(success: boolean): void };
export function fileDigest(file: string): string | null;
export function isWorkspaceOutput(file: string): boolean;
export function normalize(file: string): string;
export function readTransactions(): BuildTransaction[];
export function runningTransactions(): BuildTransaction[];
export const transactionRoot: string;
export function waitForBuilds(): Promise<void>;
