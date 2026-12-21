/**
 * 远程控制动作代码生成器
 */

import type { CodeGeneratorContext } from './types.js';

export interface RemoteControlActionConfig {
    controlType: 'business' | 'event';
    targetProjectId: string;
    businessCommand?: string;
    commandParams?: Record<string, any>;
    targetPageId?: string;
    targetPageUid?: string;
    targetComponentId?: string;
    componentAction?: string;
    targetTriggerKey?: string;
}

/**
 * 生成远程控制动作代码
 */
export function generateRemoteControlActionCode(
    config: RemoteControlActionConfig,
    context: CodeGeneratorContext
): string {
    const { indent } = context;
    const eventVarName = context.eventVarName || 'mouseEvent';
    const resultVarName = `remoteControlResult${context.varSuffix}`;
    const errorVarName = `remoteControlError${context.varSuffix}`;

    let code = '';

    // 防止循环：检查事件来源
    code += `${indent}// 防止远程控制循环\n`;
    code += `${indent}if (${eventVarName}?.source === 'remoteControl') {\n`;
    code += `${indent}  console.log('[RemoteControl] 跳过远程控制来源的事件');\n`;
    code += `${indent}  return;\n`;
    code += `${indent}}\n`;

    if (config.controlType === 'business') {
        // 业务指令
        code += `${indent}// 发送业务指令到远程项目\n`;
        code += `${indent}const remoteControlService = window.__remoteControlService__;\n`;
        code += `${indent}const shareMatch = window.location.pathname.match(/\\/(?:view|glrich)\\/share\\/([^/?#]+)/);\n`;
        code += `${indent}const demoParams = new URLSearchParams(window.location.search);\n`;
        code += `${indent}const demoIdleTimeoutMs = Number(demoParams.get('demoIdleTimeoutMs')) || Math.max(1, Number(demoParams.get('demoIdleTimeoutMinutes') || 60)) * 60 * 1000;\n`;
        code += `${indent}const shareCode = shareMatch?.[1] || '';\n`;
        code += `${indent}const demoSessionId = demoParams.get('demoSessionId') || '';\n`;
        code += `${indent}const sourcePageUid = demoParams.get('pageUid') || demoParams.get('pageId') || '';\n`;
        code += `${indent}if (remoteControlService) {\n`;
        code += `${indent}  try {\n`;
        code += `${indent}    await remoteControlService.sendBusinessCommand({\n`;
        code += `${indent}    projectId: '${config.targetProjectId}',\n`;
        code += `${indent}    shareCode,\n`;
        code += `${indent}    demoSessionId,\n`;
        code += `${indent}    demoIdleTimeoutMs,\n`;
        code += `${indent}    sourcePageUid,\n`;
        code += `${indent}    command: '${config.businessCommand}',\n`;
        code += `${indent}    params: ${JSON.stringify(config.commandParams || {})}\n`;
        code += `${indent}    });\n`;
        code += `${indent}  } catch (${errorVarName}) {\n`;
        code += `${indent}    console.error('[RemoteControl] 发送业务指令失败', ${errorVarName});\n`;
        code += `${indent}  }\n`;
        code += `${indent}} else {\n`;
        code += `${indent}  console.warn('[RemoteControl] 远程控制服务未初始化');\n`;
        code += `${indent}}\n`;
    } else {
        // 事件指令
        code += `${indent}// 发送事件指令到远程项目\n`;
        code += `${indent}const remoteControlService = window.__remoteControlService__;\n`;
        code += `${indent}const demoParams = new URLSearchParams(window.location.search);\n`;
        code += `${indent}const demoIdleTimeoutMs = Number(demoParams.get('demoIdleTimeoutMs')) || Math.max(1, Number(demoParams.get('demoIdleTimeoutMinutes') || 60)) * 60 * 1000;\n`;
        code += `${indent}if (remoteControlService) {\n`;
        code += `${indent}  try {\n`;
        code += `${indent}    const ${resultVarName} = await remoteControlService.sendEventCommand({\n`;
        code += `${indent}    projectId: '${config.targetProjectId}',\n`;
        code += `${indent}    shareCode: (window.location.pathname.match(/\\/(?:view|glrich)\\/share\\/([^/?#]+)/)?.[1] || ''),\n`;
        code += `${indent}    demoSessionId: demoParams.get('demoSessionId') || '',\n`;
        code += `${indent}    demoIdleTimeoutMs,\n`;
        code += `${indent}    sourcePageUid: demoParams.get('pageUid') || demoParams.get('pageId') || '',\n`;
        code += `${indent}    pageId: '${config.targetPageUid || config.targetPageId}',\n`;
        code += `${indent}    targetPageUid: '${config.targetPageUid || config.targetPageId}',\n`;
        code += `${indent}    componentId: '${config.targetComponentId}',\n`;
        code += `${indent}    targetComponentId: '${config.targetComponentId}',\n`;
        code += `${indent}    action: '${config.targetTriggerKey || config.componentAction}',\n`;
        code += `${indent}    targetTriggerKey: '${config.targetTriggerKey || config.componentAction}',\n`;
        code += `${indent}    eventData: ${eventVarName} || {}\n`;
        code += `${indent}    });\n`;
        code += `${indent}    if (${resultVarName}?.failed || Number(${resultVarName}?.delivered ?? 1) === 0) {\n`;
        code += `${indent}      console.warn('[RemoteControl] 事件指令未送达演示端', ${resultVarName});\n`;
        code += `${indent}    }\n`;
        code += `${indent}  } catch (${errorVarName}) {\n`;
        code += `${indent}    console.error('[RemoteControl] 发送事件指令失败', ${errorVarName});\n`;
        code += `${indent}  }\n`;
        code += `${indent}} else {\n`;
        code += `${indent}  console.warn('[RemoteControl] 远程控制服务未初始化');\n`;
        code += `${indent}}\n`;
    }

    return code;
}
