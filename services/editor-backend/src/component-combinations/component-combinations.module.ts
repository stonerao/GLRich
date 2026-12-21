import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionsModule } from '../permissions/permissions.module';
import { UsersModule } from '../users/users.module';
import { ComponentCombinationsController } from './component-combinations.controller';
import { ComponentCombinationsService } from './component-combinations.service';
import { ComponentCombination } from './entities/component-combination.entity';
import { ComponentCombinationVersion } from './entities/component-combination-version.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([ComponentCombination, ComponentCombinationVersion]),
    PermissionsModule,
    UsersModule,
  ],
  controllers: [ComponentCombinationsController],
  providers: [ComponentCombinationsService],
  exports: [ComponentCombinationsService],
})
export class ComponentCombinationsModule {}
