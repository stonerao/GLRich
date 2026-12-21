import { BadRequestException } from '@nestjs/common';
import type { cliModelQueryParametersSchema } from '@w3d/contracts/schemas';
import type { z } from 'zod';
import { resolveQueryParameters } from '../data-model/parameters';
import { cliError } from './protocol';

export function prepareQueryParameters(parameters: z.infer<typeof cliModelQueryParametersSchema>) {
  if (new Set(parameters.map(parameter => parameter.name)).size !== parameters.length) {
    throw cliError(422, 'DATA_MODEL_PARAMETER_INVALID', '查询参数名必须唯一');
  }
  try {
    // SQL 只描述零行结果。必填参数没有默认值时使用普通字面值绑定。
    const samples = { STRING: 'sample', INTEGER: 0, NUMBER: 0, BOOLEAN: false, DATE: '2000-01-01', DATETIME: '2000-01-01 00:00:00', JSON: '{}' };
    return resolveQueryParameters(parameters, Object.fromEntries(parameters.filter(p =>
      p.required && !Object.hasOwn(p, 'defaultValue'),
    ).map(p => [p.name, samples[p.type]])));
  } catch (error) {
    if (error instanceof BadRequestException) throw cliError(422, 'DATA_MODEL_PARAMETER_INVALID', '查询参数或默认值无效');
    throw error;
  }
}
