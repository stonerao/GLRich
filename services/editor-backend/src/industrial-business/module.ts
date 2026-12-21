import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectsModule } from '../projects/projects.module';
import { IndustrialSession } from './entities/session';
import { IndustrialTaskRecord } from './entities/task';
import { IndustrialBusinessEvent } from './entities/event';
import { IndustrialBusinessController } from './controller';
import { IndustrialSourceService } from './source.service';
import { IndustrialStoreService } from './store.service';
import { IndustrialFactsService } from './facts.service';
import { IndustrialSessionService } from './session.service';
import { IndustrialTasksService } from './tasks.service';
import { IndustrialRecordsService } from './records.service';
import { IndustrialHistoryService } from './history.service';
import { IndustrialTaskPageService } from './task-page.service';

@Module({
  imports: [
    ProjectsModule,
    TypeOrmModule.forFeature([
      IndustrialSession,
      IndustrialTaskRecord,
      IndustrialBusinessEvent,
    ]),
  ],
  controllers: [IndustrialBusinessController],
  providers: [
    IndustrialSourceService,
    IndustrialStoreService,
    IndustrialFactsService,
    IndustrialSessionService,
    IndustrialTasksService,
    IndustrialRecordsService,
    IndustrialHistoryService,
    IndustrialTaskPageService,
  ],
})
export class IndustrialBusinessModule {}
