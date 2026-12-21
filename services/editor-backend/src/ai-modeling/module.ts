import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AIModule } from '../ai/ai.module';
import { ModelsModule } from '../models/models.module';
import { ProjectsModule } from '../projects/projects.module';
import { AIModelingController } from './controller';
import { AIModelingService } from './service';
import { AIModelingJob } from './entities/job.entity';
import { BlenderWorkerClient } from './worker-client';
import { ModelingProvider } from './provider';
import { AgentModule } from '../agent/agent.module';

@Module({
  imports: [
    ConfigModule,
    AIModule,
    AgentModule,
    ModelsModule,
    ProjectsModule,
    TypeOrmModule.forFeature([AIModelingJob]),
  ],
  controllers: [AIModelingController],
  providers: [AIModelingService, BlenderWorkerClient, ModelingProvider],
  exports: [AIModelingService],
})
export class AIModelingModule {}
