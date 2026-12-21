import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AgentConversation } from './entities/agent-conversation.entity';

/**
 * 统一校验 Agent 会话归属，避免用任意 conversationId 建立跨用户关联。
 *
 * 指向 Harness 自己的 `agent_conversations` 表（历史 `conversations`
 * 属于旧 AI 聊天层，两者不可混用）。
 */
@Injectable()
export class AgentConversationAccessService {
  constructor(
    @InjectRepository(AgentConversation)
    private readonly conversationRepository: Repository<AgentConversation>,
  ) {}

  async assertOwned(userId: string, conversationId: string) {
    const owned = await this.conversationRepository.findOne({
      where: { id: conversationId, userId },
      select: { id: true, metadataJson: true },
    });
    if (!owned) throw new NotFoundException({ code: 'AGENT_CONVERSATION_GONE', message: 'Agent 会话不存在' });
    return owned.metadataJson?.excerpt;
  }
}
