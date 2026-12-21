import { BadRequestException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import * as XLSX from 'xlsx';
import type { ParseFileSourceDto } from '../dto/file-source.dto';

export type ParsedSheetRows = {
  originalName: string;
  sheetIndex: number;
  rows: unknown[][];
  hasHeader?: boolean;
};

export type FileReadLimits = { rows: number; columns: number; sheets: number; cells: number };

function checkDimensions(rows: number, columns: number, limits?: FileReadLimits) {
  if (limits && (rows > limits.rows || columns > limits.columns || rows * columns > limits.cells)) {
    throw new BadRequestException('文件的行列或单元格总数超过导入限制');
  }
}

export function sourceFileType(filePath: string) {
  const ext = extname(filePath).toLowerCase();
  if (ext === '.xlsx' || ext === '.xls') return 'EXCEL';
  if (ext === '.csv') return 'CSV';
  if (ext === '.json') return 'JSON';
  if (ext === '.txt') return 'TXT';
  throw new BadRequestException('支持 Excel、CSV、JSON、TXT 文件');
}

function delimitedRows(text: string, delimiter: string, limits?: FileReadLimits): string[][] {
  const rows: string[][] = [],
    row: string[] = [];
  let value = '',
    quoted = false,
    closed = false;
  const cell = () => {
    row.push(value);
    checkDimensions(1, row.length, limits);
    value = '';
    closed = false;
  };
  const record = () => {
    cell();
    if (row.some((item) => item !== '')) {
      checkDimensions(rows.length + 1, row.length, limits);
      rows.push([...row]);
    }
    row.length = 0;
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === delimiter) cell();
    else if (char === '\r' || char === '\n') {
      record();
      if (char === '\r' && text[index + 1] === '\n') index += 1;
    } else if (char === '"' && value === '' && !closed) quoted = true;
    else {
      if (closed || char === '"')
        throw new BadRequestException(
          '分隔文本的引号不匹配，请检查文件与分隔符',
        );
      value += char;
    }
  }
  if (quoted) throw new BadRequestException('分隔文本存在未闭合的引号');
  if (value !== '' || row.length || closed) record();
  return rows;
}

function jsonRows(text: string, limits?: FileReadLimits): Pick<ParsedSheetRows, 'rows' | 'hasHeader'> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BadRequestException('JSON 语法无效');
  }
  if (!Array.isArray(data) || !data.length)
    throw new BadRequestException('JSON 需要非空对象数组或二维数组');
  const cell = (value: unknown) =>
    value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
  if (data.every(Array.isArray)) {
    checkDimensions(data.length, data.reduce((width, row) => Math.max(width, row.length), 0), limits);
    return { rows: data.map((row: unknown[]) => row.map(cell)) };
  }
  if (
    !data.every(
      (row: unknown) =>
        row !== null && typeof row === 'object' && !Array.isArray(row),
    )
  )
    throw new BadRequestException('JSON 每行必须统一为对象或数组');
  const records = data as Record<string, unknown>[];
  const names = new Set<string>();
  for (const row of records) {
    for (const name of Object.keys(row)) names.add(name);
    checkDimensions(records.length + 1, names.size, limits);
  }
  const headers = [...names];
  if (!headers.length) throw new BadRequestException('JSON 没有可导入字段');
  return {
    rows: [
      headers,
      ...records.map((row) =>
        headers.map((header) =>
          Object.prototype.hasOwnProperty.call(row, header)
            ? cell(row[header])
            : null,
        ),
      ),
    ],
    // 对象键就是表头，不能因首行开关把第一条记录丢掉。
    hasHeader: true,
  };
}

export function readFileSheets(
  absolutePath: string,
  options: Pick<ParseFileSourceDto, 'encoding' | 'delimiter'>,
): ParsedSheetRows[] {
  return readFileSheetBytes(absolutePath, readFileSync(absolutePath), options);
}

export function readFileSheetBytes(
  fileName: string,
  buffer: Buffer,
  options: Pick<ParseFileSourceDto, 'encoding' | 'delimiter'>,
  limits?: FileReadLimits,
): ParsedSheetRows[] {
  const fileType = sourceFileType(fileName);
  if (fileType === 'EXCEL') {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true, ...(limits ? { sheetRows: limits.rows + 1 } : {}) });
    if (limits && workbook.SheetNames.length > limits.sheets) throw new BadRequestException('文件工作表数超过导入限制');
    return workbook.SheetNames.map((originalName, sheetIndex) => {
      const sheet = workbook.Sheets[originalName];
      const ref = sheet?.['!fullref'] ?? sheet?.['!ref'];
      if (limits && ref) {
        const { s, e } = XLSX.utils.decode_range(ref);
        checkDimensions(e.r - s.r + 1, e.c - s.c + 1, limits);
      }
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        blankrows: false,
        raw: false,
      });
      return { originalName, sheetIndex, rows };
    }).filter((sheet) => sheet.rows.length > 0);
  }
  let text: string;
  try {
    text = new TextDecoder(options.encoding || 'utf-8', { fatal: true }).decode(
      buffer,
    );
  } catch {
    throw new BadRequestException('无法按所选编码读取文件，请调整文件编码');
  }
  const data =
    fileType === 'JSON'
      ? jsonRows(text, limits)
      : {
          rows: delimitedRows(
            text,
            options.delimiter ?? (fileType === 'TXT' ? '\t' : ','),
            limits,
          ),
        };
  return [{ originalName: '数据', sheetIndex: 0, ...data }];
}
