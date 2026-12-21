import { Controller, Get, Logger, NotFoundException, Param, Query } from '@nestjs/common';
import { existsSync, promises as fs } from 'fs';
import { join, resolve } from 'path';
import { ok } from '../api-response';
import { getW3DRuntimePaths } from '../../config/runtime-paths';
import {
  builtinComponentConfig,
  componentCatalog,
  componentSummary,
  publicComponentEntries,
  searchComponents,
} from '../../component-catalog/catalog';

type ComponentConfigPayload = ReturnType<typeof builtinComponentConfig>;

@Controller('api/component')
export class ApiCompatComponentController {
  private readonly logger = new Logger(ApiCompatComponentController.name);

  @Get('config')
  async getComponentConfig() {
    const config = builtinComponentConfig();
    const presentation = await this.loadPresentationOverrides();
    if (presentation) {
      // 外部配置只覆盖展示名和排序；身份、可见性和主分类始终来自构建目录。
      for (const category of config.categories) {
        const override = presentation.categories.find((item) => item.keyName === category.keyName);
        if (override?.displayName) category.displayName = override.displayName;
        if (override?.icon) category.icon = override.icon;
        if (Number.isFinite(override?.sortOrder)) category.sortOrder = override!.sortOrder;
      }
      for (const component of config.components) {
        const override = presentation.components.find((item) => item.keyName === component.keyName);
        if (override?.displayName && override.displayName !== component.keyName) component.displayName = override.displayName;
        if (Number.isFinite(override?.sortOrder)) component.sortOrder = override!.sortOrder;
      }
    }
    return ok(config);
  }

  @Get('catalog')
  getCatalog(@Query('query') query?: string) {
    return ok({
      schemaVersion: componentCatalog.schemaVersion,
      revision: componentCatalog.revision,
      categories: componentCatalog.categories,
      components: searchComponents(query ?? '').map(componentSummary),
    });
  }

  @Get('catalog/:key')
  getCapability(@Param('key') key: string) {
    const entry = publicComponentEntries.find((item) => item.metadata.key === key);
    if (!entry) throw new NotFoundException('组件不在公开目录中');
    return ok({ revision: componentCatalog.revision, ...entry, ...componentSummary(entry) });
  }

  private async loadPresentationOverrides(): Promise<ComponentConfigPayload | null> {
    const candidates = [
      process.env.COMPONENT_CONFIG_FILE || process.env.GLRICH_COMPONENT_CONFIG_FILE,
      join(getW3DRuntimePaths().publicRoot, 'component-config.json'),
      resolve(process.cwd(), 'dist', 'public', 'component-config.json'),
      resolve(__dirname, '../../../public/component-config.json'),
      resolve(__dirname, '../../../../public/component-config.json'),
    ].filter((item): item is string => Boolean(item));
    for (const filePath of new Set(candidates)) {
      if (!existsSync(filePath)) continue;
      try {
        const parsed = JSON.parse(await fs.readFile(filePath, 'utf8')) as ComponentConfigPayload;
        if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.components)) {
          this.logger.warn(`组件展示配置格式无效，已跳过: ${filePath}`);
          continue;
        }
        return parsed;
      } catch {
        this.logger.warn(`读取组件展示配置失败，使用内置目录: ${filePath}`);
      }
    }
    return null;
  }
}
