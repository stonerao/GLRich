import type { CliRuntimeVariableResult } from '@w3d/contracts/schemas';
import { validateVariableValue, type VariableType } from '@w3d/variables';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';
import type { RuntimeReceipt, RuntimeVariableTarget } from './runtime-session';

export function assertRuntimeVariableValue(type: VariableType, value: unknown) {
  try {
    validateVariableValue(type, value);
  } catch {
    throw cliError(422, 'VARIABLE_BINDING_TYPE_MISMATCH', '此值不符合固定版本的变量类型', { expected: type });
  }
}

export function variableOutcome(action: NonNullable<RuntimeReceipt['variableAction']>, target: RuntimeVariableTarget, result: CliRuntimeVariableResult, now: number): Partial<RuntimeReceipt> {
  const write = action.type === 'preview.variable.set';
  const invalid = { status: write ? 'unconfirmed' : 'failed', code: 'RUNTIME_VARIABLE_RESULT_INVALID' } as const;
  if (!('variable' in result)) {
    if (result.reason === 'unconfirmed') return { status: 'unconfirmed', code: 'RUNTIME_VARIABLE_UNCONFIRMED' };
    return { status: 'failed', browserApplied: false,
      code: result.reason === 'value-unavailable' ? 'RUNTIME_VARIABLE_VALUE_UNAVAILABLE' : 'RUNTIME_VARIABLE_UNAVAILABLE' };
  }
  const { variable } = result;
  try {
    validateVariableValue(target.type, variable.value);
  } catch {
    return invalid;
  }
  const observedVariable = { ...variable, id: target.id, name: target.ref.name, type: target.type };
  if (!result.ok) {
    return write && variable.version !== action.expectedVersion
      ? { status: 'failed', code: 'RUNTIME_VARIABLE_STATE_CHANGED', runtimeExecuted: true, browserApplied: false, observedVariable }
      : invalid;
  }
  if (write) {
    if (result.previousVersion !== action.expectedVersion || variable.version === action.expectedVersion ||
        projectRequestHash(variable.value) !== projectRequestHash(action.value)) return invalid;
  } else if (result.previousVersion !== undefined) return invalid;
  return { status: 'succeeded', confirmedAt: new Date(now).toISOString(), runtimeExecuted: true, browserApplied: write, observedVariable };
}
