import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import { AiSkill } from '../ai/entities/ai-skill.entity';
import { AIModelingJob } from '../ai-modeling/entities/job.entity';
import { Conversation } from '../ai/entities/conversation.entity';
import { DataTransformMatchSample } from '../ai/entities/data-transform-match-sample.entity';
import { Message } from '../ai/entities/message.entity';
import { AgentEvent } from '../agent/entities/agent-event.entity';
import { AgentAttachment } from '../agent/entities/agent-attachment.entity';
import { AgentConversation } from '../agent/entities/agent-conversation.entity';
import { AgentMessage } from '../agent/entities/agent-message.entity';
import { AgentOutbox } from '../agent/entities/agent-outbox.entity';
import { AgentRun } from '../agent/entities/agent-run.entity';
import { AgentSnapshot } from '../agent/entities/agent-snapshot.entity';
import { AgentStep } from '../agent/entities/agent-step.entity';
import { BugReport } from '../bug-reports/entities/bug-report.entity';
import { CliCredential, CliDraftPlan, CliExportJob, CliOperation, CliReleaseApproval } from '../cli/entities';
import { CliRuntimeSession } from '../cli/runtime-session';
import { CliProjectEvent } from '../cli/project-events';
import { ComponentCombination } from '../component-combinations/entities/component-combination.entity';
import { ComponentCombinationVersion } from '../component-combinations/entities/component-combination-version.entity';
import { CustomComponent } from '../custom-components/entities/custom-component.entity';
import { CustomComponentVersion } from '../custom-components/entities/custom-component-version.entity';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { DataAccessDataset, DataAccessWebhook } from '../data-access/dataset/entities';
import { DataAccessShare } from '../data-access/entities/data-access-share.entity';
import { DataAccessGroup } from '../data-access/entities/data-access-group.entity';
import { DbSource } from '../data-access/entities/db-source.entity';
import { DbSourceShare } from '../data-access/entities/db-source-share.entity';
import { FileSource } from '../data-access/entities/file-source.entity';
import { FileSourceShare } from '../data-access/entities/file-source-share.entity';
import { FileSourceTable } from '../data-access/entities/file-source-table.entity';
import { FileSourceVersion } from '../data-access/entities/file-source-version.entity';
import { HttpSource } from '../data-access/entities/http-source.entity';
import { DataModel } from '../data-model/entities/model';
import { DataModelGroup } from '../data-model/entities/group';
import { DatasetCategory } from '../dataset-categories/entity';
import { Model } from '../models/entities/model.entity';
import { ModelUpload } from '../models/entities/model-upload.entity';
import { IndustrialSession } from '../industrial-business/entities/session';
import { IndustrialTaskRecord } from '../industrial-business/entities/task';
import { IndustrialBusinessEvent } from '../industrial-business/entities/event';
import { OperationLog } from '../operation-logs/entities/operation-log.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { ProjectCommunityItem } from '../project-community/entities/project-community-item.entity';
import { ProjectPage } from '../project-pages/entities/project-page.entity';
import { ProjectRelease } from '../project-releases/entities/project-release.entity';
import { ProjectReleasePage } from '../project-releases/entities/project-release-page.entity';
import { ProjectShare } from '../project-shares/entities/project-share.entity';
import { ProjectTemplate } from '../project-templates/entities/project-template.entity';
import { Project } from '../projects/entities/project.entity';
import { ProjectCreationRequest } from '../projects/entities/project-creation-request.entity';
import { Resource } from '../resources/entities/resource.entity';
import { RolePermission } from '../role-permissions/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { ShareLink } from '../share-links/entities/share-link.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { User } from '../users/entities/user.entity';
import { loadRuntimeEnvFromFiles } from '../config/runtime-env';

/** TypeORM 运行时与迁移 CLI 共用的实体清单，避免两处 schema 漂移。 */
export const databaseEntities = [
  User,
  Model,
  ModelUpload,
  IndustrialSession,
  IndustrialTaskRecord,
  IndustrialBusinessEvent,
  Resource,
  Project,
  ProjectCreationRequest,
  ProjectPage,
  ProjectRelease,
  ProjectReleasePage,
  ProjectShare,
  ShareLink,
  ProjectTemplate,
  ProjectCommunityItem,
  Role,
  Permission,
  UserRole,
  RolePermission,
  Conversation,
  Message,
  AiSkill,
  AIModelingJob,
  DataTransformMatchSample,
  AgentRun,
  AgentAttachment,
  AgentStep,
  AgentEvent,
  AgentOutbox,
  AgentSnapshot,
  AgentConversation,
  AgentMessage,
  CustomComponent,
  CustomComponentVersion,
  ComponentCombination,
  ComponentCombinationVersion,
  DbSource,
  DbSourceShare,
  DataAccess,
  DataAccessDataset,
  DataAccessWebhook,
  DataAccessShare,
  FileSource,
  FileSourceShare,
  FileSourceTable,
  FileSourceVersion,
  HttpSource,
  DataAccessGroup,
  DataModel,
  DataModelGroup,
  DatasetCategory,
  BugReport,
  OperationLog,
  CliCredential,
  CliDraftPlan,
  CliOperation,
  CliRuntimeSession,
  CliProjectEvent,
  CliReleaseApproval,
  CliExportJob,
];

/**
 * 创建主业务 MySQL 的统一配置。
 * 默认关闭 synchronize，仅允许通过 migration 改变 schema，避免应用启动时意外修改数据表。
 */
export function createDatabaseOptions(
  env: NodeJS.ProcessEnv = process.env,
): DataSourceOptions {
  loadRuntimeEnvFromFiles(env);

  return {
    type: 'mysql',
    host: requireEnvironmentValue(env, 'DB_HOST'),
    port: parsePort(env.DB_PORT),
    username: requireEnvironmentValue(env, 'DB_USERNAME'),
    password: requireEnvironmentValue(env, 'DB_PASSWORD'),
    database: requireEnvironmentValue(env, 'DB_DATABASE'),
    entities: databaseEntities,
    migrations: [join(__dirname, 'migrations', '*.{js,ts}')],
    migrationsTableName: 'typeorm_migrations',
    migrationsTransactionMode: 'all',
    migrationsRun: false,
    synchronize: parseBoolean(env.DB_SYNCHRONIZE, false),
    logging: parseBoolean(env.DB_LOGGING, false),
  };
}

function requireEnvironmentValue(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`缺少数据库配置：${name}`);
  }
  return value;
}

function parsePort(value: string | undefined): number {
  const port = Number(value || 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`DB_PORT 无效：${value || ''}`);
  }
  return port;
}

function parseBoolean(
  value: string | undefined,
  defaultValue: boolean,
): boolean {
  if (value === undefined || value === '') {
    return defaultValue;
  }
  return value.toLowerCase() === 'true';
}
