import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AIModule } from '../ai/ai.module';
import { ProjectsModule } from '../projects/projects.module';
import { Conversation } from '../ai/entities/conversation.entity';
import { AgentAttachmentParserService } from './agent-attachment-parser.service';
import { AgentAttachmentDeferredParserService } from './agent-attachment-deferred-parser.service';
import { AgentAttachmentService } from './agent-attachment.service';
import {
  AgentAttachmentContentLengthInterceptor,
  AgentAttachmentTempCleanupInterceptor,
} from './agent-attachment.interceptors';
import { AgentAttachmentsController } from './agent-attachments.controller';
import { AgentConversationService } from './agent-conversation.service';
import { AgentConversationsController } from './agent-conversations.controller';
import { AgentDraftPlannerService } from './agent-draft-planner.service';
import { AgentConversationAccessService } from './agent-conversation-access.service';
import { AgentEventStreamService } from './agent-event-stream.service';
import { AgentEventStoreService } from './agent-event-store.service';
import { AgentOutboxDispatcherService } from './agent-outbox-dispatcher.service';
import { AgentProviderGatewayService } from './agent-provider-gateway.service';
import { AgentSnapshotService } from './agent-snapshot.service';
import { AgentPageEditService } from './page-edit.service';
import { DataAccessModule } from '../data-access/data-access.module';
import { DataModelModule } from '../data-model/module';
import { AgentRunsController } from './agent-runs.controller';
import { AgentAttachment } from './entities/agent-attachment.entity';
import { AgentConversation } from './entities/agent-conversation.entity';
import { AgentEvent } from './entities/agent-event.entity';
import { AgentMessage } from './entities/agent-message.entity';
import { AgentOutbox } from './entities/agent-outbox.entity';
import { AgentRun } from './entities/agent-run.entity';
import { AgentSnapshot } from './entities/agent-snapshot.entity';
import { AgentStep } from './entities/agent-step.entity';
import { AgentRunService } from './agent-run.service';
import { AgentRunRecoveryService } from './agent-run-recovery.service';
import { AgentToolCatalogService } from './agent-tool-catalog.service';
import { AgentUsagePolicyService } from './agent-usage-policy.service';
import { AgentHttpAccessDraftPlannerService } from './agent-http-access-draft-planner.service';
import { AgentDataBindingDraftPlannerService } from './agent-data-binding-draft-planner.service';
import { AgentComponentCombinationDraftPlannerService } from './agent-component-combination-draft-planner.service';
import { CustomComponentsModule } from '../custom-components/custom-components.module';
import { AgentCustomComponentDraftPlannerService } from './agent-custom-component-draft-planner.service';
import { AgentDashboardDraftPlannerService } from './agent-dashboard-draft-planner.service';
import { MessageLogService } from './harness/session/message-log.service';

/**
 * 统一 Agent 的持久化边界。
 * 接入 AppModule 与数据库实体清单后才会正式启用。
 */
@Module({
  imports: [
    AIModule,
    DataAccessModule,
    DataModelModule,
    ProjectsModule,
    CustomComponentsModule,
    TypeOrmModule.forFeature([
      AgentRun,
      Conversation,
      AgentAttachment,
      AgentStep,
      AgentEvent,
      AgentOutbox,
      AgentSnapshot,
      AgentConversation,
      AgentMessage,
    ]),
  ],
  controllers: [
    AgentRunsController,
    AgentAttachmentsController,
    AgentConversationsController,
  ],
  providers: [
    AgentPageEditService,
    AgentRunService,
    AgentRunRecoveryService,
    AgentEventStoreService,
    AgentEventStreamService,
    AgentOutboxDispatcherService,
    AgentDraftPlannerService,
    AgentConversationAccessService,
    AgentConversationService,
    MessageLogService,
    AgentProviderGatewayService,
    AgentSnapshotService,
    AgentAttachmentParserService,
    AgentAttachmentDeferredParserService,
    AgentAttachmentService,
    AgentAttachmentContentLengthInterceptor,
    AgentAttachmentTempCleanupInterceptor,
    AgentToolCatalogService,
    AgentUsagePolicyService,
    AgentHttpAccessDraftPlannerService,
    AgentDataBindingDraftPlannerService,
    AgentComponentCombinationDraftPlannerService,
    AgentCustomComponentDraftPlannerService,
    AgentDashboardDraftPlannerService,
  ],
  exports: [AgentRunService, AgentAttachmentService],
})
export class AgentModule {}
