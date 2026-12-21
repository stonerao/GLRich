import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionsModule } from '../permissions/permissions.module';
import { UsersModule } from '../users/users.module';
import { CustomComponentsModule } from '../custom-components/custom-components.module';
import { AIController } from './ai.controller';
import { AIService } from './ai.service';
import { AiSkill } from './entities/ai-skill.entity';
import { Conversation } from './entities/conversation.entity';
import { DataTransformMatchSample } from './entities/data-transform-match-sample.entity';
import { Message } from './entities/message.entity';

/**
 * AI 模块
 * 提供通义千问对话能力、组件生成、场景分析等功能
 *
 * `PermissionsModule` + `UsersModule` 是给 `PermissionGuard` 用的：
 * AI 管理配置是平台级写入能力，必须校验 `platform:manage`。
 * 缺了这两个导入**应用会直接启动失败**（守卫的依赖解析不到），
 * 而单测发现不了 —— 这只能在真机启动时才暴露。
 */
@Module({
    imports: [
        ConfigModule,
        TypeOrmModule.forFeature([Conversation, Message, AiSkill, DataTransformMatchSample]),
        PermissionsModule,
        UsersModule,
        CustomComponentsModule,
    ],
    controllers: [AIController],
    providers: [AIService],
    exports: [AIService],
})
export class AIModule {}
