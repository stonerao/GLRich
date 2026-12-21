import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../common/guards/permission.guard';
import type { DataAccessUserContext } from '../data-access/db-source.service';
import { parse } from '../data-model/types';
import { DatasetCategoryService } from './service';

const fields = z.object({
  name: z.string().trim().min(1).max(100),
  parentId: z.uuid().nullable(),
});
const selection = z.object({
  items: z
    .array(
      z.object({
        kind: z.enum(['access', 'model']),
        id: z.string().min(1).max(100),
      }),
    )
    .min(1),
});
const assignment = selection.extend({ categoryId: z.uuid().nullable() });
const copy = assignment.extend({ requestId: z.uuid() });

@Controller('api/dataset-categories')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class DatasetCategoryController {
  constructor(private readonly categories: DatasetCategoryService) {}

  @Get()
  list() {
    return this.categories.list();
  }

  @Post()
  @RequirePermission('datamanagement:manage')
  create(@Body() body: unknown) {
    return this.categories.save(null, parse(fields, body));
  }

  @Patch(':id')
  @RequirePermission('datamanagement:manage')
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.categories.save(id, parse(fields.partial(), body));
  }

  @Delete(':id')
  @RequirePermission('datamanagement:manage')
  remove(@Param('id') id: string) {
    return this.categories.remove(id);
  }

  @Put('assignments')
  @RequirePermission('datamanagement:manage')
  assign(@Body() body: unknown, @Req() req: { user: DataAccessUserContext }) {
    const { items, categoryId } = parse(assignment, body);
    return this.categories.transfer(items, categoryId, req.user);
  }

  @Post('datasets/copy')
  @RequirePermission('datamanagement:manage')
  copy(@Body() body: unknown, @Req() req: { user: DataAccessUserContext }) {
    const { items, categoryId, requestId } = parse(copy, body);
    return this.categories.transfer(items, categoryId, req.user, requestId);
  }

  @Post('datasets/batch-delete')
  @RequirePermission('datamanagement:manage')
  deleteDatasets(
    @Body() body: unknown,
    @Req() req: { user: DataAccessUserContext },
  ) {
    return this.categories.deleteDatasets(
      parse(selection, body).items,
      req.user,
    );
  }
}
