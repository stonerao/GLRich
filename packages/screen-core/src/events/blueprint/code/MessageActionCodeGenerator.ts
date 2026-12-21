import type { CodeGeneratorContext } from './types.js';

interface MessageActionConfig {
    message?: unknown;
    type?: string;
    duration?: number;
}

export function generateMessageActionCode(config: MessageActionConfig, context: CodeGeneratorContext): string {
    const options = {
        message: String(config.message ?? ''),
        type: ['info', 'success', 'warning', 'error'].includes(config.type ?? '') ? config.type : 'info',
        duration: config.duration ?? 3000
    };
    return `${context.indent}__GLRICH_RUNTIME__.showMessage?.(${JSON.stringify(options)})\n`;
}
