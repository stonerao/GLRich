import { BadGatewayException, BadRequestException } from '@nestjs/common';
import type { ProtocolRequest } from '../agent/harness/provider/protocol';
import { desktopInference } from './desktop-inference';
import type { AIService } from './ai.service';
import { desktopActionTool, desktopExtensionTools } from './desktop-extension-tools';

const extensionTools = [...desktopExtensionTools, desktopActionTool];

// 桌面端负责循环和工具执行。服务端只接受一轮消息，模型地址与凭据始终取站点配置。
export async function desktopModelTurn(config: ReturnType<AIService['resolveAgentModelConfig']>, input: unknown, signal: AbortSignal) {
    const body = input as { messages?: unknown[]; tools?: { type?: string; function?: { name?: string } }[] } | null;
    if (!Array.isArray(body?.messages) || !body.messages.length || body.messages.length > 160 ||
        !Array.isArray(body.tools) || body.tools.length > 5 ||
        !body.tools.every(tool => tool?.type === 'function' && ['glrich_commands', 'glrich_skill',
            ...extensionTools.map(item => item.function.name)].includes(tool.function?.name || '')) ||
        new Set(body.tools.map(tool => tool.function?.name)).size !== body.tools.length ||
        Buffer.byteLength(JSON.stringify(body)) > 512 * 1024) {
        throw new BadRequestException('桌面模型请求超出消息或工具范围');
    }
    try {
        const tools = body.tools.map(tool => (extensionTools.find(item => item.function.name === tool.function?.name) ?? tool).function);
        return await desktopInference(config, { messages: body.messages as ProtocolRequest['messages'], tools: tools as ProtocolRequest['tools'] }, signal);
    } catch {
        throw new BadGatewayException('所选模型调用失败，请检查模型状态和工具调用能力');
    }
}
