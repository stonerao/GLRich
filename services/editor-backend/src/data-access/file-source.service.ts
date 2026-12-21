import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource, QueryFailedError, Repository, type EntityManager, type QueryRunner } from 'typeorm';
import {
  FileSourceColumnVo,
  ImportFileSheetDto,
  ImportFileSourceDto,
  ParsedFileSourceVo,
  ParseFileSourceDto,
} from './dto/file-source.dto';
import { FileSource } from './entities/file-source.entity';
import { FileSourceTable } from './entities/file-source-table.entity';
import { FileSourceVersion } from './entities/file-source-version.entity';
import { DataAccessUserContext } from './db-source.service';
import { FileSourceShareService } from './file-source-share.service';
import { getW3DRuntimePaths } from '../config/runtime-paths';
import { readFileSheetBytes, readFileSheets, sourceFileType } from './files/read';
import { drop, indexColumn } from './files/sql';

export type NormalizedColumn = {
  columnIndex: number;
  dbColumnName: string;
  originalColumnName: string;
  columnAlias?: string;
  dataType: string;
  maxLength?: number;
  precision?: number;
  scale?: number;
  isPrimaryKey?: boolean;
  sampleValues?: string[];
};

type FileImportErrorContext = {
  sourceName?: string;
  fileName?: string;
  sheetName?: string;
  sheetIndex?: number;
  tableName?: string;
};

type PreparedFile = {
  fileType: string;
  rowCount: number;
  sheets: { originalName: string; sheetIndex: number; rows: unknown[][]; columns: NormalizedColumn[] }[];
};
const CLI_FILE_IMPORT_LIMITS = { rows: 100_001, columns: 256, sheets: 32, cells: 1_000_000 };

const FILE_TABLE_RESERVED_COLUMNS = new Set([
  '_id',
  '_row_index',
  '_import_version',
  'created_at',
]);
const UPLOAD_REFERENCE_PREFIX = '/uploads/data-access-files/';
const SOURCE_FILE_EXTENSIONS = ['.csv', '.txt', '.json', '.xls', '.xlsx'];

@Injectable()
export class FileSourceService {
  private readonly uploadRoot = path.join(
    getW3DRuntimePaths().runtimeRoot,
    'file-source-uploads',
  );

  constructor(
    @InjectRepository(FileSource)
    private readonly fileSourceRepo: Repository<FileSource>,
    @InjectRepository(FileSourceTable)
    private readonly fileTableRepo: Repository<FileSourceTable>,
    @InjectRepository(FileSourceVersion)
    private readonly fileVersionRepo: Repository<FileSourceVersion>,
    private readonly dataSource: DataSource,
    private readonly fileShares: FileSourceShareService,
  ) {}

  async saveUpload(userId: string, file?: Express.Multer.File, importId?: string) {
    if (!file) {
      throw new BadRequestException('缺少上传文件');
    }

    const ext = path.extname(file.originalname || '').toLowerCase();
    const fileType = sourceFileType(file.originalname || '');

    const fileId = importId ?? randomUUID();
    const safeName = `${fileId}${ext}`;
    const directory = this.uploadDirectory(userId);
    await fs.promises.mkdir(directory, { recursive: true });
    const destination = path.join(directory, safeName);
    if (importId) {
      const temporary = destination + '.tmp';
      try {
        await fs.promises.writeFile(temporary, file.buffer, { mode: 0o600 });
        await fs.promises.rename(temporary, destination);
      } finally {
        await fs.promises.rm(temporary, { force: true });
      }
    } else {
      await fs.promises.writeFile(destination, file.buffer, { flag: 'wx' });
    }

    return {
      fileId,
      fileName: file.originalname,
      fileSize: file.size,
      fileType,
      fileExtension: ext,
      filePath: UPLOAD_REFERENCE_PREFIX + safeName,
    };
  }

  prepareCliFile(fileName: string, buffer: Buffer, options: Pick<ParseFileSourceDto, 'hasHeader' | 'encoding' | 'delimiter'>, allowEmpty = false) {
    const parsed = readFileSheetBytes(fileName, buffer, options, CLI_FILE_IMPORT_LIMITS);
    let cells = 0, rowCount = 0;
    const sheets = parsed.filter((sheet) => sheet.rows.length).map((sheet) => {
      const width = sheet.rows.reduce((max, row) => Math.max(max, row.length), 0);
      cells += width * sheet.rows.length;
      if (cells > CLI_FILE_IMPORT_LIMITS.cells || width > CLI_FILE_IMPORT_LIMITS.columns) {
        throw new BadRequestException('文件的列或单元格总数超过导入限制');
      }
      const { headers, dataRows } = this.splitHeaderRows(sheet.rows, sheet.hasHeader ?? options.hasHeader !== false);
      rowCount += dataRows.length;
      return { originalName: sheet.originalName, sheetIndex: sheet.sheetIndex, headers, rows: dataRows };
    });
    if (!sheets.length || (!allowEmpty && !rowCount)) throw new BadRequestException('文件至少需要一条数据记录');
    if (rowCount >= CLI_FILE_IMPORT_LIMITS.rows) throw new BadRequestException('文件的数据行数超过导入限制');
    return { rowCount, sheets };
  }

  prepareCliImport(fileName: string, buffer: Buffer, options: Pick<ParseFileSourceDto, 'hasHeader' | 'encoding' | 'delimiter'>): PreparedFile {
    const { sheets, rowCount } = this.prepareCliFile(fileName, buffer, options);
    return {
      fileType: sourceFileType(fileName), rowCount,
      sheets: sheets.map(({ headers, rows, ...sheet }) => ({
        ...sheet, rows, columns: this.fitImportColumns(this.buildColumns(headers, rows, true), rows),
      })),
    };
  }

  private cliTableName(sourceId: string, sheetIndex: number) {
    return this.cliTablePrefix(sourceId) + sheetIndex;
  }

  private cliTablePrefix(sourceId: string) {
    const id = sourceId.replace(/-/g, '');
    return `da_file_${id.slice(0, 16)}_${id.slice(16)}_`;
  }

  async stageCliImport(runner: QueryRunner, sourceId: string, prepared: PreparedFile) {
    await this.clearCliImport(runner, sourceId, prepared);
    for (const { sheetIndex, columns } of prepared.sheets) {
      await this.createPhysicalTable(this.cliTableName(sourceId, sheetIndex), columns, undefined, (sql) => runner.query(sql + ' ROW_FORMAT=DYNAMIC'));
    }
  }

  async clearCliImport(runner: QueryRunner, sourceId: string, prepared: PreparedFile) {
    await drop(runner, sourceId, prepared.sheets.map(({ sheetIndex }) => this.cliTableName(sourceId, sheetIndex)));
  }

  async removeAbandonedCliImport(runner: QueryRunner, sourceId: string, userId: string) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(sourceId)) {
      throw new BadRequestException('文件导入来源标识无效');
    }
    if (await runner.manager.existsBy(FileSource, { id: sourceId }) ||
        await runner.manager.existsBy(FileSourceTable, { sourceId })) {
      throw new BadRequestException('文件导入已存在正式登记，暂存回收已跳过');
    }
    const tables: { name: string }[] = await runner.query(
      `SELECT TABLE_NAME AS name FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' AND REGEXP_LIKE(TABLE_NAME, ?, 'c')`,
      ['^' + this.cliTablePrefix(sourceId) + '[0-9]+$'],
    );
    await drop(runner, sourceId, tables.map(({ name }) => name));
    const directory = this.uploadDirectory(userId);
    for (const extension of SOURCE_FILE_EXTENSIONS) {
      const destination = path.join(directory, sourceId + extension);
      await fs.promises.rm(destination, { force: true });
      await fs.promises.rm(destination + '.tmp', { force: true });
    }
  }

  async saveCliImport(manager: EntityManager, input: {
    sourceId: string; userId: string; name: string; remark?: string; prepared: PreparedFile;
    upload: Pick<Awaited<ReturnType<FileSourceService['saveUpload']>>, 'fileName' | 'filePath' | 'fileSize'>;
  }) {
    const { sourceId, userId, name, remark, upload, prepared } = input;
    const { fileType, rowCount, sheets } = prepared;
    await manager.insert(FileSource, {
      id: sourceId, sourceName: name, ownerId: userId, fileName: upload.fileName,
      filePath: upload.filePath, fileSize: upload.fileSize, fileType,
      sheetCount: sheets.length, rowCount, currentVersion: 1, status: 1, remark: remark ?? '',
    });
    for (const { originalName, sheetIndex, columns, rows } of sheets) {
      const tableName = this.cliTableName(sourceId, sheetIndex);
      await this.insertRows(tableName, columns, rows, 1, (sql, params) => manager.query(sql, params));
      await manager.save(FileSourceTable, manager.create(FileSourceTable, {
        sourceId, tableName, sheetName: originalName, sheetIndex, rowCount: rows.length,
        columnCount: columns.length, columns, primaryKey: '', remark: '',
      }));
    }
    await manager.insert(FileSourceVersion, {
      sourceId, versionNumber: 1, operationType: 'IMPORT', fileName: upload.fileName, fileSize: upload.fileSize,
      rowsAffected: rowCount, operationStatus: 'SUCCESS', errorMessage: '',
    });
  }

  async parse(dto: ParseFileSourceDto, userId: string): Promise<ParsedFileSourceVo> {
    const sheets = this.readSheets(dto, userId);

    const parsedSheets = sheets.map((sheet) => {
      const hasHeader = sheet.hasHeader ?? dto.hasHeader !== false;
      const { headers, dataRows } = this.splitHeaderRows(sheet.rows, hasHeader);
      const columns = this.buildColumns(headers, dataRows);
      return {
        originalName: sheet.originalName,
        sheetIndex: sheet.sheetIndex,
        hasHeader,
        totalRows: dataRows.length,
        totalColumns: columns.length,
        columns,
        previewData: dataRows.slice(0, 10),
      };
    });

    return {
      totalRows: parsedSheets.reduce((sum, sheet) => sum + sheet.totalRows, 0),
      totalColumns: parsedSheets.reduce(
        (max, sheet) => Math.max(max, sheet.totalColumns),
        0,
      ),
      sheetCount: parsedSheets.length,
      sheets: parsedSheets,
    };
  }

  async importFile(
    dto: ImportFileSourceDto,
    user: DataAccessUserContext,
  ): Promise<{
    source: FileSource;
    tables: FileSourceTable[];
  }> {
    this.validateImportDto(dto);

    const parsedSheets = this.readSheets(dto, user.id);
    const source = await this.fileSourceRepo.save(
      this.fileSourceRepo.create({
        sourceName: dto.sourceName,
        ownerId: user.id,
        fileName: dto.fileName,
        filePath: dto.filePath,
        fileSize: dto.fileSize,
        fileType: sourceFileType(dto.filePath),
        sheetCount: dto.sheets.length,
        rowCount: 0,
        currentVersion: 1,
        status: 1,
        remark: dto.remark || '',
      }),
    );

    const createdTableNames: string[] = [];
    const tables: FileSourceTable[] = [];
    let importedRows = 0;
    let errorContext: FileImportErrorContext = {
      sourceName: dto.sourceName,
      fileName: dto.fileName,
    };

    try {
      for (const sheetConfig of dto.sheets) {
        errorContext = {
          sourceName: dto.sourceName,
          fileName: dto.fileName,
          sheetName: sheetConfig.originalName,
          sheetIndex: sheetConfig.sheetIndex,
        };
        const parsedSheet = parsedSheets.find(
          (sheet) => sheet.sheetIndex === sheetConfig.sheetIndex,
        );
        if (!parsedSheet) {
          throw new BadRequestException(
            `Sheet ${sheetConfig.originalName || sheetConfig.sheetIndex} 不存在`,
          );
        }

        const hasHeader =
          parsedSheet.hasHeader ??
          sheetConfig.hasHeader ??
          dto.hasHeader ??
          true;
        const { dataRows } = this.splitHeaderRows(parsedSheet.rows, hasHeader);
        const columns = this.normalizeColumns(sheetConfig.columns, dataRows);
        if (!columns.length) {
          throw new BadRequestException(
            `Sheet ${parsedSheet.originalName} 没有可导入字段`,
          );
        }

        const tableName = this.buildPhysicalTableName(
          source.id,
          sheetConfig.sheetIndex,
        );
        errorContext = { ...errorContext, tableName };
        await this.createPhysicalTable(
          tableName,
          columns,
          sheetConfig.primaryKey,
        );
        createdTableNames.push(tableName);
        await this.insertRows(
          tableName,
          columns,
          dataRows,
          source.currentVersion,
        );

        const tableEntity = await this.fileTableRepo.save(
          this.fileTableRepo.create({
            sourceId: source.id,
            tableName,
            sheetName: parsedSheet.originalName,
            sheetIndex: sheetConfig.sheetIndex,
            rowCount: dataRows.length,
            columnCount: columns.length,
            columns,
            primaryKey:
              sheetConfig.primaryKey ||
              columns.find((column) => column.isPrimaryKey)?.dbColumnName ||
              '',
            remark: '',
          }),
        );
        importedRows += dataRows.length;
        tables.push(tableEntity);
      }

      source.rowCount = importedRows;
      await this.fileSourceRepo.save(source);
      await this.fileVersionRepo.save(
        this.fileVersionRepo.create({
          sourceId: source.id,
          versionNumber: source.currentVersion,
          operationType: 'IMPORT',
          fileName: source.fileName,
          fileSize: source.fileSize,
          rowsAffected: importedRows,
          operationStatus: 'SUCCESS',
          errorMessage: '',
        }),
      );

      return { source, tables };
    } catch (error) {
      await Promise.all(
        createdTableNames.map((tableName) =>
          this.dataSource
            .query(`DROP TABLE IF EXISTS ${this.escapeId(tableName)}`)
            .catch(() => {}),
        ),
      );
      await this.fileTableRepo
        .delete({ sourceId: source.id })
        .catch(() => undefined);
      await this.fileVersionRepo
        .delete({ sourceId: source.id })
        .catch(() => undefined);
      await this.fileSourceRepo.remove(source).catch(() => undefined);
      throw this.toFileImportException(error, errorContext);
    }
  }

  async findAll(user: DataAccessUserContext): Promise<FileSource[]> {
    return this.fileSourceRepo.find({
      where: this.isSuperAdmin(user) ? {} : { ownerId: user.id },
      order: { createdAt: 'DESC' },
    });
  }

  prepareSheets(
    dto: Pick<
      ImportFileSourceDto,
      'fileId' | 'filePath' | 'hasHeader' | 'encoding' | 'delimiter' | 'sheets'
    >,
    userId: string,
  ) {
    this.validateImportDto({ sourceName: '文件更新', sheets: dto.sheets });
    const parsed = this.readSheets(dto, userId);
    return dto.sheets.map((config) => {
      const sheet = parsed.find(
        (sheet) => sheet.sheetIndex === config.sheetIndex,
      );
      if (!sheet)
        throw new BadRequestException(
          `Sheet ${config.originalName || config.sheetIndex} 不存在`,
        );
      const { headers, dataRows } = this.splitHeaderRows(
        sheet.rows,
        sheet.hasHeader ?? config.hasHeader ?? dto.hasHeader ?? true,
      );
      if (
        config.columns.some(
          (column) =>
            !Number.isInteger(column.columnIndex) ||
            column.columnIndex < 0 ||
            column.columnIndex >= headers.length,
        )
      )
        throw new BadRequestException('字段列索引超出当前工作表范围');
      return {
        sheetIndex: sheet.sheetIndex,
        sheetName: sheet.originalName,
        rows: dataRows,
        columns: this.normalizeColumns(config.columns, dataRows),
      };
    });
  }

  async findById(id: string, user: DataAccessUserContext): Promise<FileSource> {
    const source = await this.fileSourceRepo.findOne({ where: { id } });
    if (!source) {
      throw new NotFoundException(`文件数据源 ${id} 不存在`);
    }
    this.assertReadable(source, user);
    return source;
  }

  async findForModel(
    id: string,
    user: DataAccessUserContext,
  ): Promise<FileSource> {
    const source = await this.fileSourceRepo.findOne({ where: { id } });
    if (!source) throw new NotFoundException('文件数据源不存在');
    if (
      this.isSuperAdmin(user) ||
      source.ownerId === user.id ||
      (await this.fileShares.canUse(id, user))
    ) {
      return source;
    }
    throw new ForbiddenException('无权限访问该文件数据源');
  }

  async findTablesForModel(
    sourceId: string,
    user: DataAccessUserContext,
  ): Promise<FileSourceTable[]> {
    await this.findForModel(sourceId, user);
    return this.fileTableRepo.find({
      where: { sourceId },
      order: { sheetIndex: 'ASC' },
    });
  }

  async findTables(
    sourceId: string,
    user: DataAccessUserContext,
  ): Promise<FileSourceTable[]> {
    await this.findById(sourceId, user);
    return this.fileTableRepo.find({
      where: { sourceId },
      order: { sheetIndex: 'ASC' },
    });
  }

  async findTableByPhysicalName(
    tableName: string,
    user?: DataAccessUserContext,
  ): Promise<FileSourceTable> {
    const table = await this.fileTableRepo.findOne({ where: { tableName } });
    if (!table) {
      throw new NotFoundException(`文件数据表 ${tableName} 不存在`);
    }
    if (user) {
      await this.findById(table.sourceId, user);
    }
    return table;
  }

  async getTableColumns(
    tableName: string,
    user: DataAccessUserContext,
    options: { enabledOnly?: boolean; sourceId?: string } = {},
  ): Promise<FileSourceColumnVo[]> {
    const table = await this.findTableByPhysicalName(tableName);
    const source = await this.findById(table.sourceId, user);
    if (options.enabledOnly && source.status !== 1)
      throw new BadRequestException('文件数据源已禁用');
    if (options.sourceId && table.sourceId !== options.sourceId)
      throw new BadRequestException('文件数据表不属于当前数据接入来源');
    return this.fileColumns(table);
  }

  async getTableColumnsForModel(
    tableName: string,
    sourceId: string,
    user: DataAccessUserContext,
  ): Promise<FileSourceColumnVo[]> {
    const table = await this.findTableByPhysicalName(tableName);
    if (table.sourceId !== sourceId)
      throw new BadRequestException('文件数据表不属于当前数据接入来源');
    const source = await this.findForModel(sourceId, user);
    if (source.status !== 1) throw new BadRequestException('文件数据源已停用');
    return this.fileColumns(table);
  }

  private fileColumns(table: FileSourceTable): FileSourceColumnVo[] {
    return (table.columns || []).map((column) => ({
      name: column.dbColumnName || column.name,
      type: column.dataType || column.type || 'VARCHAR',
      nullable: true,
      key: column.isPrimaryKey ? 'MUL' : '',
      defaultValue: null,
      comment: column.columnAlias || column.originalColumnName || '',
    }));
  }

  assertReadable(source: FileSource, user: DataAccessUserContext) {
    if (this.isSuperAdmin(user) || source.ownerId === user.id) {
      return;
    }
    throw new ForbiddenException('无权限访问该文件数据源');
  }

  private isSuperAdmin(user: DataAccessUserContext) {
    return user?.isSuperAdmin === true || Number(user?.isSuperAdmin || 0) === 1;
  }

  private uploadDirectory(userId: string) {
    const account = createHash('sha256').update(userId).digest('hex');
    return path.join(this.uploadRoot, account);
  }

  private readSheets(dto: ParseFileSourceDto, userId: string) {
    const { fileId, filePath } = dto;
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(fileId)) {
      throw new BadRequestException('文件ID非法');
    }

    const fileName = fileId + path.extname(filePath || '');
    if (filePath !== UPLOAD_REFERENCE_PREFIX + fileName) {
      throw new BadRequestException('文件路径与文件ID不匹配');
    }

    sourceFileType(fileName);
    const absolutePath = path.join(this.uploadDirectory(userId), fileName);
    if (!fs.existsSync(absolutePath)) {
      throw new BadRequestException('当前账号的上传文件不可用，请重新上传');
    }
    return readFileSheets(absolutePath, dto);
  }

  private validateImportDto(
    dto: Pick<ImportFileSourceDto, 'sourceName' | 'sheets'>,
  ) {
    if (!String(dto.sourceName || '').trim()) {
      throw new BadRequestException('文件数据源名称不能为空');
    }
    if (!dto.sheets?.length) {
      throw new BadRequestException('至少选择一个 Sheet 导入');
    }

    dto.sheets.forEach((sheet, index) => {
      if (!Number.isInteger(Number(sheet.sheetIndex))) {
        throw new BadRequestException(`第 ${index + 1} 个 Sheet 索引无效`);
      }
      if (!Array.isArray(sheet.columns) || !sheet.columns.length) {
        throw new BadRequestException(
          `Sheet ${sheet.originalName || sheet.sheetIndex} 没有可导入字段`,
        );
      }
    });
  }

  private splitHeaderRows(rows: any[][], hasHeader: boolean) {
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    if (hasHeader) {
      const headers = this.normalizeRowWidth(rows[0] || [], width).map(
        (value, index) =>
          String(
            value === null || value === undefined || value === ''
              ? `列${index + 1}`
              : value,
          ).trim(),
      );
      return {
        headers,
        dataRows: rows
          .slice(1)
          .map((row) => this.normalizeRowWidth(row, width)),
      };
    }

    return {
      headers: Array.from({ length: width }, (_, index) => `列${index + 1}`),
      dataRows: rows.map((row) => this.normalizeRowWidth(row, width)),
    };
  }

  private normalizeRowWidth(row: any[], width: number) {
    return Array.from({ length: width }, (_, index) =>
      row[index] === undefined ? '' : row[index],
    );
  }

  private buildColumns(headers: string[], rows: any[][], fullColumn = false): NormalizedColumn[] {
    const usedNames = new Set<string>(FILE_TABLE_RESERVED_COLUMNS);
    return headers.map((header, index) => {
      const values = rows
        .map((row) => row[index])
        .filter(
          (value) => value !== undefined && value !== null && value !== '',
        );
      const samples = values.slice(0, 20);
      const inferred = fullColumn ? values : samples;
      const dataType = this.inferColumnType(inferred);
      const typing = fullColumn ? this.cliColumnTyping(dataType, inferred) : { dataType };
      return {
        columnIndex: index,
        dbColumnName: this.toUniqueIdentifier(
          header,
          `col_${index + 1}`,
          usedNames,
        ),
        originalColumnName: header || `列${index + 1}`,
        columnAlias: header || `列${index + 1}`,
        dataType: typing.dataType,
        maxLength:
          typing.dataType === 'VARCHAR' ? this.inferMaxLength(inferred) : undefined,
        precision: typing.dataType === 'DECIMAL' ? typing.precision ?? 20 : undefined,
        scale: typing.dataType === 'DECIMAL' ? typing.scale ?? 4 : undefined,
        nullable: true,
        isPrimaryKey: false,
        sampleValues: samples.map((value) => String(value)),
      };
    });
  }

  private cliColumnTyping(dataType: string, values: unknown[]): Pick<NormalizedColumn, 'dataType' | 'precision' | 'scale'> {
    if (dataType === 'DECIMAL') {
      let integerDigits = 1, scale = 0;
      for (const value of values) {
        const [integer, fraction = ''] = String(value).trim().replace(/^-/, '').split('.');
        integerDigits = Math.max(integerDigits, integer.length);
        scale = Math.max(scale, fraction.length);
      }
      if (scale <= 30 && integerDigits + scale <= 65) return { dataType, precision: integerDigits + scale, scale };
      dataType = 'TEXT';
    }
    if (dataType === 'BIGINT' && values.some((value) => {
      const integer = BigInt(String(value).trim());
      return integer < -9223372036854775808n || integer > 9223372036854775807n;
    })) dataType = 'TEXT';
    // 文本列用 TEXT，避免多列 UTF-8 VARCHAR 构成超出 MySQL 行长度限制的表。
    if (dataType === 'VARCHAR') dataType = 'TEXT';
    if (dataType === 'TEXT' && values.some((value) => Buffer.byteLength(String(value)) > 65535)) {
      throw new BadRequestException('文件文本单元格超过 65,535 字节');
    }
    return { dataType };
  }

  private fitImportColumns(columns: NormalizedColumn[], rows: unknown[][]) {
    // 给 InnoDB 16 KiB 页的页内行上限留出记录头和系统列空间。
    const columnBytes = ({ dataType, maxLength, precision }: NormalizedColumn) => {
      if (dataType === 'TEXT') return 42;
      if (dataType === 'VARCHAR') return (maxLength ?? 0) * 4 + 2;
      if (dataType === 'DECIMAL') return Math.ceil((precision ?? 20) / 2) + 2;
      return 9;
    };
    const total = (fields: NormalizedColumn[]) => fields.reduce((bytes, column) => bytes + columnBytes(column), 0);
    if (total(columns) <= 7500) return columns;
    const fitted = columns.map((column) => {
      if (column.dataType !== 'TEXT') return column;
      const maxLength = rows.reduce((width, row) => Math.max(width, String(row[column.columnIndex] ?? '').length), 1);
      return maxLength < 10 ? { ...column, dataType: 'VARCHAR', maxLength } : column;
    });
    if (total(fitted) > 7500) throw new BadRequestException('工作表字段长度超过单表行限制');
    return fitted;
  }

  private normalizeColumns(
    columns: ImportFileSheetDto['columns'],
    rows: any[][],
  ) {
    const usedNames = new Set<string>(FILE_TABLE_RESERVED_COLUMNS);
    return (columns || []).map((column, index) => {
      const columnIndex = column.columnIndex ?? index;
      if (!Number.isInteger(columnIndex) || columnIndex < 0)
        throw new BadRequestException('字段列索引无效');
      const samples = rows
        .map((row) => row[columnIndex])
        .filter(
          (value) => value !== undefined && value !== null && value !== '',
        )
        .slice(0, 20);
      const dataType = this.normalizeDataType(
        column.dataType || this.inferColumnType(samples),
      );
      return {
        columnIndex,
        dbColumnName: this.toUniqueIdentifier(
          column.dbColumnName || column.originalColumnName,
          `col_${index + 1}`,
          usedNames,
        ),
        originalColumnName: column.originalColumnName || `列${index + 1}`,
        columnAlias:
          column.columnAlias || column.originalColumnName || `列${index + 1}`,
        dataType,
        maxLength:
          dataType === 'VARCHAR'
            ? Math.min(
                Math.max(
                  Number(column.maxLength || this.inferMaxLength(samples)),
                  1,
                ),
                1000,
              )
            : undefined,
        precision:
          dataType === 'DECIMAL' ? Number(column.precision ?? 20) : undefined,
        scale: dataType === 'DECIMAL' ? Number(column.scale ?? 4) : undefined,
        nullable: true,
        isPrimaryKey: !!column.isPrimaryKey,
        sampleValues: samples.map((value) => String(value)),
      };
    });
  }

  private inferColumnType(values: any[]) {
    if (!values.length) return 'VARCHAR';

    const normalizedValues = values
      .map((value) => String(value).trim())
      .filter(Boolean);
    if (!normalizedValues.length) return 'VARCHAR';

    if (
      normalizedValues.every((value) => /^(true|false|是|否|0|1)$/i.test(value))
    ) {
      return 'VARCHAR';
    }

    if (normalizedValues.every((value) => /^-?\d+$/.test(value))) {
      return normalizedValues.some(
        (value) => Math.abs(Number(value)) > 2147483647,
      )
        ? 'BIGINT'
        : 'INT';
    }

    if (normalizedValues.every((value) => /^-?\d+(\.\d+)?$/.test(value))) {
      return 'DECIMAL';
    }

    if (
      normalizedValues.every((value) =>
        /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(value),
      )
    ) {
      return 'DATE';
    }

    if (
      normalizedValues.every((value) =>
        /^\d{4}[-/]\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(
          value,
        ),
      )
    ) {
      return 'DATETIME';
    }

    return normalizedValues.some((value) => value.length > 255)
      ? 'TEXT'
      : 'VARCHAR';
  }

  private inferMaxLength(values: any[]) {
    const maxLength = values.reduce(
      (max, value) => Math.max(max, String(value ?? '').length),
      0,
    );
    return Math.min(Math.max(maxLength + 32, 64), 1000);
  }

  private normalizeDataType(type: string) {
    const upper = String(type || 'VARCHAR').toUpperCase();
    if (
      [
        'INT',
        'BIGINT',
        'DECIMAL',
        'DATE',
        'DATETIME',
        'TEXT',
        'VARCHAR',
      ].includes(upper)
    ) {
      return upper;
    }
    return 'VARCHAR';
  }

  private buildPhysicalTableName(sourceId: string, sheetIndex: number) {
    const normalizedId = sourceId.replace(/-/g, '').slice(0, 16);
    return `da_file_${normalizedId}_${sheetIndex}`;
  }

  private async createPhysicalTable(
    tableName: string,
    columns: NormalizedColumn[],
    primaryKey?: string,
    query: (sql: string) => Promise<unknown> = (sql) => this.dataSource.query(sql),
  ) {
    const columnDefinitions = columns.map((column) => {
      return `${this.escapeId(column.dbColumnName)} ${this.toSqlType(column)} NULL`;
    });
    const key = columns.find((column) => column.dbColumnName === primaryKey);
    const primaryIndex = key
      ? `, INDEX ${this.escapeId(`idx_${primaryKey}`)} (${indexColumn(key)})`
      : '';

    const sql = `
      CREATE TABLE ${this.escapeId(tableName)} (
        ${this.escapeId('_id')} BIGINT NOT NULL AUTO_INCREMENT,
        ${this.escapeId('_row_index')} INT NOT NULL,
        ${columnDefinitions.join(',\n        ')},
        ${this.escapeId('_import_version')} INT NOT NULL DEFAULT 1,
        ${this.escapeId('created_at')} DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (${this.escapeId('_id')})
        ${primaryIndex}
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `;
    await query(sql);
  }

  async insertRows(
    tableName: string,
    columns: NormalizedColumn[],
    rows: any[][],
    version: number,
    query: (sql: string, params: any[]) => Promise<any> = (sql, params) =>
      this.dataSource.query(sql, params),
  ) {
    if (!rows.length) return;

    const columnNames = [
      '_row_index',
      ...columns.map((column) => column.dbColumnName),
      '_import_version',
    ];
    const escapedColumns = columnNames
      .map((column) => this.escapeId(column))
      .join(', ');
    const chunkSize = 500;

    for (let start = 0; start < rows.length; start += chunkSize) {
      const chunk = rows.slice(start, start + chunkSize);
      const placeholders = chunk
        .map(() => `(${columnNames.map(() => '?').join(', ')})`)
        .join(', ');
      const params = chunk.flatMap((row, rowOffset) => [
        start + rowOffset + 1,
        ...columns.map((column) =>
          this.normalizeCellValue(row[column.columnIndex], column.dataType),
        ),
        version,
      ]);
      await query(
        `INSERT INTO ${this.escapeId(tableName)} (${escapedColumns}) VALUES ${placeholders}`,
        params,
      );
    }
  }

  private normalizeCellValue(value: any, dataType: string) {
    if (value === undefined || value === null || value === '') {
      return null;
    }

    if (dataType === 'BIGINT') {
      try {
        if (typeof value === 'number' && !Number.isSafeInteger(value))
          throw new Error('unsafe integer');
        return BigInt(value).toString();
      } catch {
        throw new BadRequestException(
          'BIGINT字段需要精确整数，不能包含小数或无效数字',
        );
      }
    }

    if (dataType === 'INT') {
      const numericValue = Number(value);
      return Number.isNaN(numericValue) ? null : Math.trunc(numericValue);
    }

    if (dataType === 'DECIMAL') {
      if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) return value.trim();
      const numericValue = Number(value);
      return Number.isNaN(numericValue) ? null : numericValue;
    }

    if (dataType === 'DATE' || dataType === 'DATETIME') {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) {
        return null;
      }
      if (dataType === 'DATE') {
        return date.toISOString().slice(0, 10);
      }
      return date.toISOString().slice(0, 19).replace('T', ' ');
    }

    return String(value);
  }

  toSqlType(column: NormalizedColumn) {
    if (column.dataType === 'INT') return 'INT';
    if (column.dataType === 'BIGINT') return 'BIGINT';
    if (column.dataType === 'DECIMAL') {
      const precision = Math.min(
        Math.max(Number(column.precision ?? 20), 1),
        65,
      );
      const scale = Math.min(Math.max(Number(column.scale ?? 4), 0), 30);
      return `DECIMAL(${precision}, ${Math.min(scale, precision - 1)})`;
    }
    if (column.dataType === 'DATE') return 'DATE';
    if (column.dataType === 'DATETIME') return 'DATETIME';
    if (column.dataType === 'TEXT') return 'TEXT';
    return `VARCHAR(${Math.min(Math.max(Number(column.maxLength || 255), 1), 1000)})`;
  }

  private toUniqueIdentifier(
    raw: string,
    fallback: string,
    usedNames: Set<string>,
  ) {
    const base = this.toIdentifier(raw) || fallback;
    let name = base;
    let index = 1;
    while (usedNames.has(name)) {
      name = `${base}_${index}`;
      index += 1;
    }
    usedNames.add(name);
    return name;
  }

  private toIdentifier(raw: string) {
    const normalized = String(raw || '')
      .trim()
      .replace(/[^\w\u4e00-\u9fa5]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48);
    const ascii = normalized
      .replace(/[^\w]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase();
    const identifier =
      ascii ||
      `col_${Buffer.from(normalized || 'field')
        .toString('hex')
        .slice(0, 12)}`;
    return /^\d/.test(identifier) ? `c_${identifier}` : identifier;
  }

  private escapeId(value: string) {
    return `\`${String(value).replace(/`/g, '``')}\``;
  }

  toFileImportException(error: unknown, context: FileImportErrorContext) {
    if (error instanceof HttpException) {
      return error;
    }

    const databaseError = this.pickDatabaseError(error);
    const message = databaseError.message || this.pickErrorMessage(error);
    const wrapped = new BadRequestException(`文件导入失败：${message}`);
    (wrapped as any).debug = {
      fileImport: context,
      databaseError,
    };
    return wrapped;
  }

  private pickDatabaseError(error: any) {
    const driverError =
      error instanceof QueryFailedError
        ? (error as any).driverError
        : error?.driverError || error;
    return {
      name: error?.name,
      code: driverError?.code,
      errno: driverError?.errno,
      sqlState: driverError?.sqlState,
      message:
        driverError?.sqlMessage ||
        driverError?.message ||
        this.pickErrorMessage(error),
    };
  }

  private pickErrorMessage(error: unknown) {
    if (error instanceof Error) return error.message;
    return String(error || '未知错误');
  }
}
