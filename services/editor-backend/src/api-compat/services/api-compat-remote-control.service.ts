import { Injectable } from '@nestjs/common';
import { ApiCompatRemoteControlChannelService } from './api-compat-remote-control-channel.service';

export type RemoteControlMessage = {
  type: 'business' | 'event';
  projectId: string;
  shareCode?: string;
  releaseId?: string;
  demoSessionId?: string;
  demoIdleTimeoutMs?: number;
  sourcePageUid?: string;
  timestamp?: number;
  command?: string;
  params?: Record<string, any>;
  pageId?: string;
  targetPageUid?: string;
  componentId?: string;
  targetComponentId?: string;
  componentAction?: string;
  targetTriggerKey?: string;
  eventData?: any;
};

@Injectable()
export class ApiCompatRemoteControlService {
  private readonly history = new Map<string, RemoteControlMessage[]>();
  private readonly maxHistoryPerProject = 100;

  constructor(
    private readonly remoteControlChannelService: ApiCompatRemoteControlChannelService,
  ) {}

  async acceptMessage(message: RemoteControlMessage) {
    const historyKey = this.getHistoryKey(message);
    const list = this.history.get(historyKey) || [];
    list.push({
      ...message,
      timestamp: message.timestamp || Date.now(),
    });

    if (list.length > this.maxHistoryPerProject) {
      list.splice(0, list.length - this.maxHistoryPerProject);
    }

    this.history.set(historyKey, list);
    const { delivered } = await this.remoteControlChannelService.publish(message);

    return {
      accepted: true,
      projectId: message.projectId,
      shareCode: message.shareCode,
      demoSessionId: message.demoSessionId,
      queued: list.length,
      delivered,
      timestamp: Date.now(),
    };
  }

  private getHistoryKey(message: RemoteControlMessage) {
    if (message.shareCode && message.demoSessionId) {
      return `share:${message.shareCode}:${message.demoSessionId}`;
    }
    return message.projectId;
  }
}
