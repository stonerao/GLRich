import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionsModule } from '../permissions/permissions.module';
import { UsersModule } from '../users/users.module';
import { CustomComponentsController } from './custom-components.controller';
import { CustomComponentsService } from './custom-components.service';
import { CustomComponent } from './entities/custom-component.entity';
import { CustomComponentVersion } from './entities/custom-component-version.entity';
import { CustomComponentCodePolicyService } from './custom-component-code-policy.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([CustomComponent, CustomComponentVersion]),
    PermissionsModule,
    UsersModule,
  ],
  controllers: [CustomComponentsController],
  providers: [CustomComponentsService, CustomComponentCodePolicyService],
  exports: [CustomComponentsService, CustomComponentCodePolicyService],
})
export class CustomComponentsModule {}
