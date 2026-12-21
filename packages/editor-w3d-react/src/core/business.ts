import { industrialBusinessRuntimeSchema } from '@w3d/contracts/schemas';
import { compileIndustrialProfile } from '@w3d/industrial/alumina';
import type { W3DProject } from './types.js';

export type BusinessRuntimeConfig = ReturnType<typeof industrialBusinessRuntimeSchema.parse>;
export interface BusinessRuntimeCommand { type: 'update_business_runtime'; config: unknown; expected?: unknown }

export function validateBusinessRuntime(value: unknown): BusinessRuntimeConfig {
    const config = industrialBusinessRuntimeSchema.parse(value);
    // 编译器只接收启用态；停用配置仍须通过同一份引用与业务规则校验。
    compileIndustrialProfile(config.enabled ? config : { ...config, enabled: true });
    return config;
}

export function updateBusinessRuntime(project: W3DProject, command: BusinessRuntimeCommand): W3DProject {
    if ('expected' in command && JSON.stringify(project.businessRuntime ?? null) !== JSON.stringify(command.expected ?? null)) throw new Error('业务配置已变化，请重新打开后修改');
    return { ...project, businessRuntime: validateBusinessRuntime(command.config) };
}
