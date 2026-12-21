const { parentPort, workerData } = require('node:worker_threads');
const { readFile } = require('node:fs/promises');
const { unzipSync } = require('fflate');

const MAX_TEXT_LENGTH = 50000;
const MAX_SPREADSHEET_CELLS = 200000;

/** 隔离解析器只返回纯文本，不执行公式、宏、脚本或外部链接。 */
async function main() {
  const buffer = await readFile(workerData.filePath);
  let text = '';

  if (workerData.fileType === 'PDF') {
    text = await parsePdf(buffer);
  } else if (workerData.fileType === 'DOCX') {
    text = parseDocx(buffer);
  } else if (workerData.fileType === 'SPREADSHEET') {
    text = parseXlsx(buffer);
  } else {
    throw new Error('UNSUPPORTED_DEFERRED_ATTACHMENT_TYPE');
  }

  const normalized = normalizeText(text).slice(0, MAX_TEXT_LENGTH);
  if (!normalized) throw new Error('NO_EXTRACTABLE_TEXT');
  parentPort.postMessage({ ok: true, text: normalized });
}

async function parsePdf(buffer) {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return String(result?.text || '');
  } finally {
    await parser.destroy();
  }
}

function parseDocx(buffer) {
  const files = unzipSync(new Uint8Array(buffer), {
    filter: file => file.name === 'word/document.xml'
  });
  const documentXml = files['word/document.xml'];
  if (!documentXml) throw new Error('DOCX_DOCUMENT_XML_MISSING');
  const xml = Buffer.from(documentXml).toString('utf8');
  assertSafeXml(xml);
  return decodeXmlEntities(
    xml
      .replace(/<w:tab\s*\/>/g, '\t')
      .replace(/<w:br\s*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<\/w:tc>/g, '\t')
      .replace(/<[^>]+>/g, '')
  );
}

function parseXlsx(buffer) {
  const files = unzipSync(new Uint8Array(buffer), {
    filter: file =>
      file.name === 'xl/sharedStrings.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(file.name)
  });
  const sharedStrings = parseSharedStrings(files['xl/sharedStrings.xml']);
  const sheetNames = Object.keys(files)
    .filter(name => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort()
    .slice(0, 50);
  const lines = [];
  let cellCount = 0;
  let outputLength = 0;

  for (const sheetName of sheetNames) {
    const xml = Buffer.from(files[sheetName]).toString('utf8');
    assertSafeXml(xml);
    lines.push(`[${sheetName}]`);
    outputLength += sheetName.length + 3;
    const rowMatches = xml.match(/<row\b[\s\S]*?<\/row>/g) || [];
    for (const rowXml of rowMatches) {
      const values = [];
      const cellMatches = rowXml.match(/<c\b[\s\S]*?<\/c>/g) || [];
      for (const cellXml of cellMatches) {
        cellCount += 1;
        if (cellCount > MAX_SPREADSHEET_CELLS) {
          throw new Error('XLSX_CELL_LIMIT_EXCEEDED');
        }
        values.push(parseXlsxCell(cellXml, sharedStrings));
      }
      const rowText = values.join('\t');
      lines.push(rowText);
      outputLength += rowText.length + 1;
      if (outputLength >= MAX_TEXT_LENGTH) return lines.join('\n');
    }
  }
  return lines.join('\n');
}

function parseSharedStrings(value) {
  if (!value) return [];
  const xml = Buffer.from(value).toString('utf8');
  assertSafeXml(xml);
  return (xml.match(/<si\b[\s\S]*?<\/si>/g) || []).map(item =>
    decodeXmlEntities(
      (item.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g) || [])
        .map(textNode => textNode.replace(/<[^>]+>/g, ''))
        .join('')
    )
  );
}

function parseXlsxCell(cellXml, sharedStrings) {
  const type = /\bt="([^"]+)"/.exec(cellXml)?.[1] || '';
  const rawValue = /<v>([\s\S]*?)<\/v>/.exec(cellXml)?.[1] || '';
  const inlineValue = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/.exec(cellXml)?.[1];
  const hasFormula = /<f(?:\s[^>]*)?>[\s\S]*?<\/f>/.test(cellXml);
  if (type === 's') return sharedStrings[Number(rawValue)] || '';
  if (inlineValue !== undefined) return decodeXmlEntities(inlineValue);
  if (hasFormula && !rawValue) return '[FORMULA_REMOVED]';
  return decodeXmlEntities(rawValue);
}

function assertSafeXml(xml) {
  if (/<!DOCTYPE|<!ENTITY|TargetMode\s*=\s*["']External/i.test(xml)) {
    throw new Error('UNSAFE_XML_CONTENT');
  }
}

function decodeXmlEntities(value) {
  return String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCharCode(parseInt(code, 16))
    );
}

function normalizeText(value) {
  return String(value || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

main().catch(error => {
  parentPort.postMessage({
    ok: false,
    error: String(error?.message || 'ATTACHMENT_PARSE_FAILED').slice(0, 500)
  });
});
