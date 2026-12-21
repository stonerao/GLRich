import { MigrationInterface, QueryRunner } from 'typeorm';

// 初始基线：将现有 TypeORM 实体固化为可重复执行的 MySQL 表结构。
export class InitialSchema1786893707925 implements MigrationInterface {
  name = 'InitialSchema1786893707925';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const baselineTables = [
      'ai_skills',
      'projects',
      'users',
      'messages',
      'conversations',
      'ai_data_transform_match_samples',
      'bug_reports',
      'component_combination_versions',
      'component_combinations',
      'custom_component_versions',
      'custom_components',
      'data_access',
      'data_access_group',
      'db_source',
      'file_source',
      'file_source_table',
      'file_source_version',
      'models',
      'operation_logs',
      'permissions',
      'project_community_items',
      'project_pages',
      'project_releases',
      'project_release_pages',
      'project_shares',
      'project_templates',
      'resources',
      'role_permissions',
      'roles',
      'share_links',
      'user_roles',
    ];
    const existingTables = await Promise.all(
      baselineTables.map((table) => queryRunner.hasTable(table)),
    );
    const existingCount = existingTables.filter(Boolean).length;
    if (existingCount === baselineTables.length) {
      // 兼容历史 init-db 已建全量表但尚未建立 TypeORM migration 记录的环境。
      return;
    }
    if (existingCount > 0) {
      const missingTables = baselineTables.filter(
        (_, index) => !existingTables[index],
      );
      throw new Error(
        `检测到不完整的历史数据库，拒绝自动基线；缺少表：${missingTables.join(', ')}`,
      );
    }

    await queryRunner.query(
      `CREATE TABLE \`ai_skills\` (\`id\` varchar(80) NOT NULL, \`name\` varchar(120) NOT NULL, \`target\` varchar(60) NOT NULL DEFAULT 'general', \`scope\` varchar(20) NOT NULL DEFAULT 'user', \`description\` text NULL, \`systemPrompt\` longtext NOT NULL, \`outputRules\` json NULL, \`enabled\` tinyint NOT NULL DEFAULT '1', \`createdBy\` varchar(64) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_8bd484d4d2cbebb53e871aa80d\` (\`target\`, \`enabled\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`projects\` (\`id\` varchar(36) NOT NULL, \`name\` varchar(255) NOT NULL, \`description\` text NULL, \`config\` json NULL, \`projectType\` varchar(10) NOT NULL DEFAULT '2d', \`userId\` varchar(36) NOT NULL, \`currentPublishedReleaseId\` varchar(36) NULL, \`latestReleaseId\` varchar(36) NULL, \`draftUpdatedAt\` datetime NULL, \`publishTime\` datetime NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_361a53ae58ef7034adc3c06f09\` (\`userId\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`users\` (\`id\` varchar(36) NOT NULL, \`username\` varchar(50) NOT NULL, \`nickname\` varchar(50) NULL, \`email\` varchar(100) NOT NULL, \`password\` varchar(255) NOT NULL, \`status\` int NOT NULL DEFAULT '1', \`isSuperAdmin\` tinyint NOT NULL DEFAULT '0', \`remark\` varchar(500) NULL, \`accessTimeLimitIds\` text NULL, \`lastLoginAt\` datetime NULL, \`authTokenVersion\` varchar(64) NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_fe0bb3f6520ee0469504521e71\` (\`username\`), UNIQUE INDEX \`IDX_97672ac88f789774dd47f7c8be\` (\`email\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`messages\` (\`id\` varchar(36) NOT NULL, \`conversation_id\` varchar(255) NOT NULL, \`role\` varchar(20) NOT NULL, \`content\` text NOT NULL, \`context\` json NULL, \`metadata\` json NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`conversations\` (\`id\` varchar(36) NOT NULL, \`title\` varchar(255) NOT NULL DEFAULT '新对话', \`user_id\` varchar(255) NOT NULL, \`metadata\` json NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`ai_data_transform_match_samples\` (\`id\` varchar(80) NOT NULL, \`componentType\` varchar(120) NOT NULL DEFAULT '', \`componentName\` varchar(160) NULL, \`target\` varchar(255) NOT NULL, \`targetLabel\` varchar(255) NULL, \`source\` varchar(255) NOT NULL, \`sourceLabel\` varchar(500) NULL, \`prefix\` varchar(80) NOT NULL DEFAULT '', \`suffix\` varchar(80) NOT NULL DEFAULT '', \`fallbackValue\` json NULL, \`userPrompt\` text NULL, \`hitCount\` int NOT NULL DEFAULT '1', \`enabled\` tinyint NOT NULL DEFAULT '1', \`createdBy\` varchar(64) NULL, \`metadata\` json NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_4fdab6735e32e2070e16753788\` (\`target\`, \`enabled\`), INDEX \`IDX_875570a2acf9f83e621686b1d6\` (\`componentType\`, \`target\`, \`enabled\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`bug_reports\` (\`id\` varchar(36) NOT NULL, \`title\` varchar(120) NOT NULL, \`description\` text NOT NULL, \`steps\` text NULL, \`severity\` varchar(20) NOT NULL DEFAULT 'medium', \`status\` varchar(20) NOT NULL DEFAULT 'open', \`route\` varchar(255) NULL, \`browserInfo\` text NULL, \`screenshotUrl\` varchar(500) NULL, \`reporterId\` varchar(36) NOT NULL, \`reporterName\` varchar(100) NOT NULL, \`adminRemark\` text NULL, \`handlerId\` varchar(36) NULL, \`handlerName\` varchar(100) NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`component_combination_versions\` (\`id\` varchar(36) NOT NULL, \`combinationId\` varchar(36) NOT NULL, \`version\` int NOT NULL, \`definition\` json NULL, \`previewImage\` longtext NULL, \`summary\` text NULL, \`createdBy\` varchar(64) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_6b6a2deca09f3a9b8313bcedc3\` (\`combinationId\`, \`version\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`component_combinations\` (\`id\` varchar(36) NOT NULL, \`name\` varchar(120) NOT NULL, \`description\` text NULL, \`definition\` json NULL, \`previewImage\` longtext NULL, \`version\` int NOT NULL DEFAULT '0', \`status\` varchar(20) NOT NULL DEFAULT 'draft', \`createdBy\` varchar(64) NULL, \`publishedAt\` datetime NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_42ec3de6780a9a42c7fa4ec71a\` (\`status\`, \`updated_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`custom_component_versions\` (\`id\` varchar(36) NOT NULL, \`componentId\` varchar(36) NOT NULL, \`version\` int NOT NULL, \`template\` longtext NOT NULL, \`script\` longtext NOT NULL, \`style\` longtext NOT NULL, \`manifest\` json NULL, \`previewImage\` longtext NULL, \`summary\` text NULL, \`createdBy\` varchar(64) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_e0902adf238260f5087d068279\` (\`componentId\`, \`version\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`custom_components\` (\`id\` varchar(36) NOT NULL, \`name\` varchar(120) NOT NULL, \`description\` text NULL, \`template\` longtext NOT NULL, \`script\` longtext NOT NULL, \`style\` longtext NOT NULL, \`manifest\` json NULL, \`previewImage\` longtext NULL, \`version\` int NOT NULL DEFAULT '0', \`status\` varchar(20) NOT NULL DEFAULT 'draft', \`createdBy\` varchar(64) NULL, \`publishedAt\` datetime NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_f58f88ed630ad8a2fe238fac27\` (\`status\`, \`updated_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`data_access\` (\`id\` varchar(36) NOT NULL, \`accessCode\` varchar(100) NOT NULL COMMENT '数据接入编码，唯一标识', \`ownerId\` varchar(36) NULL COMMENT '所属用户ID', \`accessName\` varchar(100) NOT NULL COMMENT '数据接入名称', \`folderId\` varchar(36) NULL COMMENT '所属数据接入文件夹ID', \`dbCode\` varchar(100) NULL COMMENT '所属数据库编码', \`sourceType\` varchar(20) NOT NULL COMMENT '数据源类型：db / file / http' DEFAULT 'db', \`fileSourceId\` varchar(36) NULL COMMENT '文件数据源ID', \`physicalTableName\` varchar(128) NULL COMMENT '文件数据源物理表名', \`mode\` varchar(20) NOT NULL COMMENT '模式：table / sql' DEFAULT 'table', \`tableName\` varchar(255) NULL COMMENT 'table模式下的目标表名', \`sqlText\` text NULL COMMENT 'sql模式下的SQL语句', \`httpConfig\` json NULL COMMENT 'HTTP 数据源配置', \`inputParams\` json NULL COMMENT '输入参数配置 [{name, type, required, defaultValue, description}]', \`outputFields\` json NULL COMMENT '输出字段配置 [{name, type, alias, description}]', \`resultType\` varchar(20) NOT NULL COMMENT '结果类型：list / object' DEFAULT 'list', \`remark\` text NULL COMMENT '备注', \`status\` int NOT NULL COMMENT '状态 1-启用 0-禁用' DEFAULT '1', \`sortOrder\` int NOT NULL COMMENT '排序' DEFAULT '0', \`blueprintData\` json NULL COMMENT '蓝图编辑器布局数据（节点位置等）', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_aeaa6626c96f85d523cf2cded2\` (\`accessCode\`), INDEX \`IDX_7abe11f63759525b1eeee762b9\` (\`ownerId\`), INDEX \`IDX_63a37d650899d5b3379fcf413f\` (\`folderId\`), INDEX \`IDX_4dbc57d80123ab6330ba22087c\` (\`dbCode\`), INDEX \`IDX_488ab71fb33be55597ea8620ac\` (\`sourceType\`), INDEX \`IDX_795687741886cae25925fb69ca\` (\`fileSourceId\`), UNIQUE INDEX \`IDX_dbc0a257b83729bcd63ecd8d3b\` (\`ownerId\`, \`accessCode\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`data_access_group\` (\`id\` varchar(36) NOT NULL, \`groupCode\` varchar(100) NOT NULL COMMENT '集合编码，唯一标识', \`ownerId\` varchar(36) NULL COMMENT '所属用户ID', \`groupName\` varchar(100) NOT NULL COMMENT '集合名称', \`dbCode\` varchar(100) NOT NULL COMMENT '所属数据库编码' DEFAULT '', \`sourceType\` varchar(20) NOT NULL COMMENT '数据源类型：db / file / http' DEFAULT 'db', \`fileSourceId\` varchar(36) NULL COMMENT '文件数据源ID', \`parentId\` varchar(36) NULL COMMENT '父级文件夹ID', \`remark\` text NULL COMMENT '备注', \`sortOrder\` int NOT NULL COMMENT '排序' DEFAULT '0', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_e952336265497b8d5ca8afb4e6\` (\`ownerId\`), INDEX \`IDX_7d7be453c03c7155ace3680e6a\` (\`dbCode\`), INDEX \`IDX_0ac9819ffe9f47579d3bad5a52\` (\`sourceType\`), INDEX \`IDX_243de5810815ccf745d98f637c\` (\`fileSourceId\`), INDEX \`IDX_fd7efc800c115ac02c5e9287d9\` (\`parentId\`), UNIQUE INDEX \`IDX_8aaaef927c06ff506f92605455\` (\`ownerId\`, \`groupCode\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`db_source\` (\`id\` varchar(36) NOT NULL, \`dbCode\` varchar(100) NOT NULL COMMENT '数据库编码，唯一标识', \`ownerId\` varchar(36) NULL COMMENT '所属用户ID', \`dbName\` varchar(100) NOT NULL COMMENT '数据库名称', \`dbType\` varchar(20) NOT NULL COMMENT '数据库类型：mysql / postgresql / mssql / dm / kingbase / gbase / oscar / xugu' DEFAULT 'mysql', \`host\` varchar(255) NOT NULL COMMENT '主机地址', \`port\` int NOT NULL COMMENT '端口' DEFAULT '3306', \`username\` varchar(100) NOT NULL COMMENT '用户名', \`password\` varchar(255) NOT NULL COMMENT '密码', \`database\` varchar(100) NOT NULL COMMENT '数据库名', \`remark\` text NULL COMMENT '备注', \`status\` int NOT NULL COMMENT '状态 1-启用 0-禁用' DEFAULT '1', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_bc567157f9930a5109c38fd1f9\` (\`dbCode\`), INDEX \`IDX_299d7dbc586c8b9ec9aa602fb9\` (\`ownerId\`), UNIQUE INDEX \`IDX_bafa1e2502eef7788a3d411a80\` (\`ownerId\`, \`dbCode\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`file_source\` (\`id\` varchar(36) NOT NULL, \`ownerId\` varchar(36) NULL COMMENT '所属用户ID', \`sourceName\` varchar(100) NOT NULL COMMENT '文件数据源名称', \`fileName\` varchar(255) NOT NULL COMMENT '原始文件名', \`filePath\` varchar(500) NOT NULL COMMENT '服务端文件路径', \`fileSize\` bigint NOT NULL COMMENT '文件大小，字节' DEFAULT '0', \`fileType\` varchar(20) NOT NULL COMMENT '文件类型' DEFAULT 'EXCEL', \`sheetCount\` int NOT NULL COMMENT 'Sheet 数量' DEFAULT '0', \`rowCount\` int NOT NULL COMMENT '总行数' DEFAULT '0', \`currentVersion\` int NOT NULL COMMENT '当前版本号' DEFAULT '1', \`status\` int NOT NULL COMMENT '状态 1-启用 0-禁用' DEFAULT '1', \`remark\` text NULL COMMENT '备注', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_6708a9be82cad9c1b9b13b66e5\` (\`ownerId\`), INDEX \`IDX_814b3c1578bcbdf1955c01aec6\` (\`sourceName\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`file_source_table\` (\`id\` varchar(36) NOT NULL, \`sourceId\` varchar(36) NOT NULL COMMENT '文件数据源ID', \`tableName\` varchar(128) NOT NULL COMMENT '物理表名', \`sheetName\` varchar(255) NOT NULL COMMENT 'Sheet 原始名称', \`sheetIndex\` int NOT NULL COMMENT 'Sheet 索引' DEFAULT '0', \`rowCount\` int NOT NULL COMMENT '行数' DEFAULT '0', \`columnCount\` int NOT NULL COMMENT '列数' DEFAULT '0', \`columns\` json NULL COMMENT '字段元数据', \`primaryKey\` varchar(128) NULL COMMENT '业务主键字段', \`remark\` text NULL COMMENT '备注', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_90b1b18bcb1f2127d1bbaf3605\` (\`sourceId\`), UNIQUE INDEX \`IDX_9c6ee7be506d3d2b519ac51cd3\` (\`tableName\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`file_source_version\` (\`id\` varchar(36) NOT NULL, \`sourceId\` varchar(36) NOT NULL COMMENT '文件数据源ID', \`versionNumber\` int NOT NULL COMMENT '版本号', \`operationType\` varchar(20) NOT NULL COMMENT '操作类型' DEFAULT 'IMPORT', \`fileName\` varchar(255) NOT NULL COMMENT '文件名', \`fileSize\` bigint NOT NULL COMMENT '文件大小，字节' DEFAULT '0', \`rowsAffected\` int NOT NULL COMMENT '影响行数' DEFAULT '0', \`operationStatus\` varchar(20) NOT NULL COMMENT '操作状态' DEFAULT 'SUCCESS', \`errorMessage\` text NULL COMMENT '错误信息', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_903cec41083e354995cfa67c8d\` (\`sourceId\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`models\` (\`id\` varchar(32) NOT NULL, \`scope\` varchar(20) NOT NULL DEFAULT 'public', \`projectId\` varchar(255) NOT NULL DEFAULT '__public__', \`name\` varchar(255) NOT NULL, \`path\` varchar(500) NOT NULL, \`fileType\` varchar(50) NOT NULL, \`fileSize\` bigint NOT NULL, \`hasThumbnail\` tinyint NOT NULL DEFAULT 0, \`createdAt\` datetime NOT NULL, \`updatedAt\` datetime NOT NULL, \`modelFiles\` json NULL, \`thumbnails\` json NULL, \`fileDetails\` json NULL, PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`operation_logs\` (\`id\` varchar(36) NOT NULL, \`userId\` varchar(36) NULL, \`username\` varchar(100) NULL, \`module\` varchar(50) NOT NULL, \`action\` varchar(50) NOT NULL, \`description\` varchar(255) NOT NULL, \`method\` varchar(20) NOT NULL, \`path\` varchar(500) NOT NULL, \`statusCode\` int NULL, \`success\` tinyint NOT NULL DEFAULT '1', \`durationMs\` int NOT NULL DEFAULT '0', \`ip\` varchar(64) NULL, \`userAgent\` text NULL, \`requestBody\` text NULL, \`responseMessage\` text NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`permissions\` (\`id\` varchar(36) NOT NULL, \`permissionName\` varchar(100) NOT NULL, \`permissionCode\` varchar(100) NOT NULL, \`resourceType\` varchar(20) NOT NULL DEFAULT 'menu', \`parentId\` varchar(36) NOT NULL DEFAULT '0', \`path\` varchar(255) NULL, \`routeName\` varchar(100) NULL, \`icon\` varchar(100) NULL, \`sortOrder\` int NOT NULL DEFAULT '0', \`status\` tinyint NOT NULL DEFAULT '1', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_048d885e86d4ba906cab6e4c9d\` (\`permissionCode\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`project_community_items\` (\`id\` varchar(36) NOT NULL, \`projectId\` varchar(36) NOT NULL, \`releaseId\` varchar(36) NOT NULL, \`title\` varchar(255) NOT NULL, \`description\` varchar(1000) NULL, \`coverImage\` varchar(500) NULL, \`projectType\` varchar(20) NOT NULL DEFAULT '2d', \`category\` varchar(100) NULL, \`tags\` json NULL, \`status\` varchar(20) NOT NULL DEFAULT 'ENABLED', \`visibility\` varchar(20) NOT NULL DEFAULT 'PUBLIC', \`createdBy\` varchar(36) NOT NULL, \`creatorName\` varchar(255) NULL, \`copyCount\` int NOT NULL DEFAULT '0', \`viewCount\` int NOT NULL DEFAULT '0', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_7cbeae77da28cf67ffde3ccfd4\` (\`projectId\`), INDEX \`IDX_18cd8473cf8d15b5ca108d8c0e\` (\`releaseId\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`project_pages\` (\`id\` varchar(36) NOT NULL, \`projectId\` varchar(36) NOT NULL, \`pageUid\` varchar(64) NOT NULL, \`pageName\` varchar(255) NOT NULL, \`pageCode\` varchar(100) NULL, \`description\` varchar(500) NULL, \`width\` int NOT NULL DEFAULT '1920', \`height\` int NOT NULL DEFAULT '1080', \`backgroundColor\` varchar(20) NULL, \`backgroundImage\` varchar(500) NULL, \`folderId\` varchar(36) NULL, \`sortOrder\` int NOT NULL DEFAULT '0', \`isHome\` tinyint NOT NULL DEFAULT '0', \`pageRole\` varchar(20) NOT NULL DEFAULT 'display', \`lockStatus\` tinyint NOT NULL DEFAULT '0', \`lockUserId\` varchar(36) NULL, \`lockUsername\` varchar(100) NULL, \`lockTime\` datetime NULL, \`contentJson\` longtext NOT NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_2a6b3f8df19041109152d69509\` (\`projectId\`), UNIQUE INDEX \`uk_project_pages_uid\` (\`projectId\`, \`pageUid\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`project_releases\` (\`id\` varchar(36) NOT NULL, \`projectId\` varchar(36) NOT NULL, \`versionNo\` int NOT NULL, \`versionName\` varchar(64) NOT NULL, \`versionRemark\` varchar(500) NULL, \`releaseStatus\` varchar(20) NOT NULL DEFAULT 'PUBLISHED', \`isCurrentPublished\` tinyint NOT NULL DEFAULT '0', \`createdBy\` varchar(36) NOT NULL, \`pageFolders\` json NULL, \`configSnapshot\` json NULL, \`projectType\` varchar(10) NOT NULL DEFAULT '2d', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_c871a1127f38577759ef7e6218\` (\`projectId\`), UNIQUE INDEX \`uk_project_releases_version\` (\`projectId\`, \`versionNo\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`project_release_pages\` (\`id\` varchar(36) NOT NULL, \`releaseId\` varchar(36) NOT NULL, \`projectId\` varchar(36) NOT NULL, \`sourcePageId\` varchar(36) NOT NULL, \`pageUid\` varchar(64) NOT NULL, \`pageName\` varchar(255) NOT NULL, \`pageCode\` varchar(100) NULL, \`description\` varchar(500) NULL, \`width\` int NOT NULL, \`height\` int NOT NULL, \`backgroundColor\` varchar(20) NULL, \`backgroundImage\` varchar(500) NULL, \`folderId\` varchar(36) NULL, \`sortOrder\` int NOT NULL DEFAULT '0', \`isHome\` tinyint NOT NULL DEFAULT '0', \`pageRole\` varchar(20) NOT NULL DEFAULT 'display', \`contentJson\` longtext NOT NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_f95a7b613d5d7566a0c246442a\` (\`releaseId\`), INDEX \`IDX_4d826d94ae870d04a64b997953\` (\`projectId\`), UNIQUE INDEX \`uk_project_release_pages_uid\` (\`releaseId\`, \`pageUid\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`project_shares\` (\`id\` varchar(36) NOT NULL, \`projectId\` varchar(36) NOT NULL, \`releaseId\` varchar(36) NOT NULL, \`shareName\` varchar(255) NULL, \`shareCode\` varchar(64) NOT NULL, \`password\` varchar(255) NULL, \`hasPassword\` tinyint NOT NULL DEFAULT '0', \`expireTime\` datetime NULL, \`maxVisitCount\` int NULL, \`visitCount\` int NOT NULL DEFAULT '0', \`routeNavConfig\` text NULL, \`status\` tinyint NOT NULL DEFAULT '1', \`tokens\` text NULL, \`createdBy\` varchar(36) NOT NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_b8bb9a78b08ddfa623eb8ce5ab\` (\`projectId\`), INDEX \`IDX_a116d80b115761e36993da7902\` (\`releaseId\`), UNIQUE INDEX \`IDX_dd374dabafb739eea01babfe18\` (\`shareCode\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`project_templates\` (\`id\` varchar(36) NOT NULL, \`projectId\` varchar(36) NOT NULL, \`releaseId\` varchar(36) NOT NULL, \`templateName\` varchar(255) NOT NULL, \`templateDesc\` varchar(1000) NULL, \`coverImage\` varchar(500) NULL, \`projectType\` varchar(20) NOT NULL DEFAULT '2d', \`category\` varchar(100) NULL, \`tags\` json NULL, \`status\` varchar(20) NOT NULL DEFAULT 'ENABLED', \`visibility\` varchar(20) NOT NULL DEFAULT 'LOGIN_VISIBLE', \`createdBy\` varchar(36) NOT NULL, \`creatorName\` varchar(255) NULL, \`useCount\` int NOT NULL DEFAULT '0', \`viewCount\` int NOT NULL DEFAULT '0', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_126158cad02a5bb17428de6a0d\` (\`projectId\`), INDEX \`IDX_e91182cf17dbc2aa6c93b0e30d\` (\`releaseId\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`resources\` (\`id\` varchar(36) NOT NULL, \`scope\` varchar(20) NOT NULL COMMENT '资源范围：public/project' DEFAULT 'public', \`projectId\` varchar(255) NOT NULL COMMENT '项目ID', \`resourceName\` varchar(255) NOT NULL COMMENT '资源名称', \`resourceType\` varchar(50) NOT NULL COMMENT '资源类型（image/model/texture等）', \`originalFileName\` varchar(255) NOT NULL COMMENT '原始文件名', \`filePath\` varchar(500) NOT NULL COMMENT '文件存储路径', \`fileUrl\` varchar(500) NOT NULL COMMENT '文件访问URL', \`fileSize\` bigint NOT NULL COMMENT '文件大小（字节）', \`mimeType\` varchar(100) NOT NULL COMMENT '文件MIME类型', \`metadata\` json NULL COMMENT '其他元数据', \`userId\` varchar(36) NULL COMMENT '上传用户ID', \`useCount\` int NOT NULL COMMENT '使用次数' DEFAULT '0', \`lastUsedTime\` datetime NULL COMMENT '最后使用时间', \`thumbnailUrl\` varchar(500) NULL COMMENT '缩略图URL', \`status\` int NOT NULL COMMENT '状态：1启用 0禁用' DEFAULT '1', \`createdAt\` datetime(6) NOT NULL COMMENT '上传时间' DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL COMMENT '更新时间' DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`idx_resources_scope_project\` (\`scope\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`role_permissions\` (\`id\` varchar(36) NOT NULL, \`roleId\` varchar(36) NOT NULL, \`permissionId\` varchar(36) NOT NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`uk_role_permission\` (\`roleId\`, \`permissionId\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`roles\` (\`id\` varchar(36) NOT NULL, \`roleName\` varchar(100) NOT NULL, \`roleCode\` varchar(100) NOT NULL, \`description\` varchar(500) NULL, \`status\` tinyint NOT NULL DEFAULT '1', \`isSystem\` tinyint NOT NULL DEFAULT '0', \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_6da95e99c706be73a6a4ba0c96\` (\`roleCode\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`share_links\` (\`id\` varchar(36) NOT NULL, \`shareId\` varchar(36) NOT NULL, \`projectId\` varchar(36) NOT NULL, \`releaseId\` varchar(36) NOT NULL, \`releasePageId\` varchar(36) NULL, \`linkType\` varchar(20) NOT NULL, \`code\` varchar(64) NOT NULL, \`fullPath\` varchar(255) NOT NULL, \`targetPageUid\` varchar(64) NULL, \`expireTime\` datetime NULL, \`maxVisitCount\` int NULL, \`visitCount\` int NOT NULL DEFAULT '0', \`status\` tinyint NOT NULL DEFAULT '1', \`createdBy\` varchar(36) NOT NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_dded3f851a7907b52139fa2508\` (\`shareId\`), UNIQUE INDEX \`IDX_f016cd6a2fee711cc2fead9a58\` (\`code\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`user_roles\` (\`id\` varchar(36) NOT NULL, \`userId\` varchar(36) NOT NULL, \`roleId\` varchar(36) NOT NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`uk_user_role\` (\`userId\`, \`roleId\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`projects\` ADD CONSTRAINT \`FK_361a53ae58ef7034adc3c06f09f\` FOREIGN KEY (\`userId\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`messages\` ADD CONSTRAINT \`FK_3bc55a7c3f9ed54b520bb5cfe23\` FOREIGN KEY (\`conversation_id\`) REFERENCES \`conversations\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`conversations\` ADD CONSTRAINT \`FK_3a9ae579e61e81cc0e989afeb4a\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`component_combination_versions\` ADD CONSTRAINT \`FK_0d96796a37e106fe64137168bd0\` FOREIGN KEY (\`combinationId\`) REFERENCES \`component_combinations\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`custom_component_versions\` ADD CONSTRAINT \`FK_7b33de390ec92963bd0ceee9f15\` FOREIGN KEY (\`componentId\`) REFERENCES \`custom_components\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`custom_component_versions\` DROP FOREIGN KEY \`FK_7b33de390ec92963bd0ceee9f15\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`component_combination_versions\` DROP FOREIGN KEY \`FK_0d96796a37e106fe64137168bd0\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`conversations\` DROP FOREIGN KEY \`FK_3a9ae579e61e81cc0e989afeb4a\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`messages\` DROP FOREIGN KEY \`FK_3bc55a7c3f9ed54b520bb5cfe23\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`projects\` DROP FOREIGN KEY \`FK_361a53ae58ef7034adc3c06f09f\``,
    );
    await queryRunner.query(`DROP INDEX \`uk_user_role\` ON \`user_roles\``);
    await queryRunner.query(`DROP TABLE \`user_roles\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_f016cd6a2fee711cc2fead9a58\` ON \`share_links\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_dded3f851a7907b52139fa2508\` ON \`share_links\``,
    );
    await queryRunner.query(`DROP TABLE \`share_links\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_6da95e99c706be73a6a4ba0c96\` ON \`roles\``,
    );
    await queryRunner.query(`DROP TABLE \`roles\``);
    await queryRunner.query(
      `DROP INDEX \`uk_role_permission\` ON \`role_permissions\``,
    );
    await queryRunner.query(`DROP TABLE \`role_permissions\``);
    await queryRunner.query(
      `DROP INDEX \`idx_resources_scope_project\` ON \`resources\``,
    );
    await queryRunner.query(`DROP TABLE \`resources\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_e91182cf17dbc2aa6c93b0e30d\` ON \`project_templates\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_126158cad02a5bb17428de6a0d\` ON \`project_templates\``,
    );
    await queryRunner.query(`DROP TABLE \`project_templates\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_dd374dabafb739eea01babfe18\` ON \`project_shares\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_a116d80b115761e36993da7902\` ON \`project_shares\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_b8bb9a78b08ddfa623eb8ce5ab\` ON \`project_shares\``,
    );
    await queryRunner.query(`DROP TABLE \`project_shares\``);
    await queryRunner.query(
      `DROP INDEX \`uk_project_release_pages_uid\` ON \`project_release_pages\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_4d826d94ae870d04a64b997953\` ON \`project_release_pages\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_f95a7b613d5d7566a0c246442a\` ON \`project_release_pages\``,
    );
    await queryRunner.query(`DROP TABLE \`project_release_pages\``);
    await queryRunner.query(
      `DROP INDEX \`uk_project_releases_version\` ON \`project_releases\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_c871a1127f38577759ef7e6218\` ON \`project_releases\``,
    );
    await queryRunner.query(`DROP TABLE \`project_releases\``);
    await queryRunner.query(
      `DROP INDEX \`uk_project_pages_uid\` ON \`project_pages\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_2a6b3f8df19041109152d69509\` ON \`project_pages\``,
    );
    await queryRunner.query(`DROP TABLE \`project_pages\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_18cd8473cf8d15b5ca108d8c0e\` ON \`project_community_items\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_7cbeae77da28cf67ffde3ccfd4\` ON \`project_community_items\``,
    );
    await queryRunner.query(`DROP TABLE \`project_community_items\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_048d885e86d4ba906cab6e4c9d\` ON \`permissions\``,
    );
    await queryRunner.query(`DROP TABLE \`permissions\``);
    await queryRunner.query(`DROP TABLE \`operation_logs\``);
    await queryRunner.query(`DROP TABLE \`models\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_903cec41083e354995cfa67c8d\` ON \`file_source_version\``,
    );
    await queryRunner.query(`DROP TABLE \`file_source_version\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_9c6ee7be506d3d2b519ac51cd3\` ON \`file_source_table\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_90b1b18bcb1f2127d1bbaf3605\` ON \`file_source_table\``,
    );
    await queryRunner.query(`DROP TABLE \`file_source_table\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_814b3c1578bcbdf1955c01aec6\` ON \`file_source\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_6708a9be82cad9c1b9b13b66e5\` ON \`file_source\``,
    );
    await queryRunner.query(`DROP TABLE \`file_source\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_bafa1e2502eef7788a3d411a80\` ON \`db_source\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_299d7dbc586c8b9ec9aa602fb9\` ON \`db_source\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_bc567157f9930a5109c38fd1f9\` ON \`db_source\``,
    );
    await queryRunner.query(`DROP TABLE \`db_source\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_8aaaef927c06ff506f92605455\` ON \`data_access_group\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_fd7efc800c115ac02c5e9287d9\` ON \`data_access_group\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_243de5810815ccf745d98f637c\` ON \`data_access_group\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_0ac9819ffe9f47579d3bad5a52\` ON \`data_access_group\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_7d7be453c03c7155ace3680e6a\` ON \`data_access_group\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_e952336265497b8d5ca8afb4e6\` ON \`data_access_group\``,
    );
    await queryRunner.query(`DROP TABLE \`data_access_group\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_dbc0a257b83729bcd63ecd8d3b\` ON \`data_access\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_795687741886cae25925fb69ca\` ON \`data_access\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_488ab71fb33be55597ea8620ac\` ON \`data_access\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_4dbc57d80123ab6330ba22087c\` ON \`data_access\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_63a37d650899d5b3379fcf413f\` ON \`data_access\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_7abe11f63759525b1eeee762b9\` ON \`data_access\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_aeaa6626c96f85d523cf2cded2\` ON \`data_access\``,
    );
    await queryRunner.query(`DROP TABLE \`data_access\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_f58f88ed630ad8a2fe238fac27\` ON \`custom_components\``,
    );
    await queryRunner.query(`DROP TABLE \`custom_components\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_e0902adf238260f5087d068279\` ON \`custom_component_versions\``,
    );
    await queryRunner.query(`DROP TABLE \`custom_component_versions\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_42ec3de6780a9a42c7fa4ec71a\` ON \`component_combinations\``,
    );
    await queryRunner.query(`DROP TABLE \`component_combinations\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_6b6a2deca09f3a9b8313bcedc3\` ON \`component_combination_versions\``,
    );
    await queryRunner.query(`DROP TABLE \`component_combination_versions\``);
    await queryRunner.query(`DROP TABLE \`bug_reports\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_875570a2acf9f83e621686b1d6\` ON \`ai_data_transform_match_samples\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_4fdab6735e32e2070e16753788\` ON \`ai_data_transform_match_samples\``,
    );
    await queryRunner.query(`DROP TABLE \`ai_data_transform_match_samples\``);
    await queryRunner.query(`DROP TABLE \`conversations\``);
    await queryRunner.query(`DROP TABLE \`messages\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_97672ac88f789774dd47f7c8be\` ON \`users\``,
    );
    await queryRunner.query(
      `DROP INDEX \`IDX_fe0bb3f6520ee0469504521e71\` ON \`users\``,
    );
    await queryRunner.query(`DROP TABLE \`users\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_361a53ae58ef7034adc3c06f09\` ON \`projects\``,
    );
    await queryRunner.query(`DROP TABLE \`projects\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_8bd484d4d2cbebb53e871aa80d\` ON \`ai_skills\``,
    );
    await queryRunner.query(`DROP TABLE \`ai_skills\``);
  }
}
