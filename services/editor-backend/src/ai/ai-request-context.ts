import { AsyncLocalStorage } from 'node:async_hooks';

const requestSignals = new AsyncLocalStorage<{
  signal: AbortSignal;
  pageRecovery: boolean;
  usage?: { promptTokens: number };
}>();

export const currentAIRequestUsage = () => requestSignals.getStore()?.usage;

export function recordAIRequestTokens(promptTokens?: number) {
  const current = requestSignals.getStore();
  if (current) {
    current.usage = promptTokens === undefined ? undefined : { promptTokens };
  }
}

export function currentAIRequestSignal(): AbortSignal | undefined {
  return requestSignals.getStore()?.signal;
}

export function withAIRequestSignal<T>(
  signal: AbortSignal,
  operation: () => T,
  pageRecovery = false,
): T {
  return requestSignals.run({ signal, pageRecovery }, operation);
}

export const usesPageRecovery = () => requestSignals.getStore()?.pageRecovery === true;
