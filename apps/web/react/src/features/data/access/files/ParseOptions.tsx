import { FieldRow, Select, Switch } from '@w3d/ui';
import type { FileParseOptions } from '../../../../api/data-access';

export const sourceFileAccept = '.xlsx,.xls,.csv,.json,.txt';
export const defaultFileParseOptions = (fileType?: string): FileParseOptions => ({ hasHeader: true, encoding: 'utf-8', delimiter: fileType === 'TXT' ? '\t' : ',' });

export function ParseOptions({ fileType, value, change, disabled }: { fileType?: string; value: FileParseOptions; change: (value: FileParseOptions) => void; disabled: boolean }) {
    const text = fileType === 'CSV' || fileType === 'TXT' || fileType === 'JSON';
    return <div className="access-form-grid">
        <FieldRow label="首行为表头" hint={fileType === 'JSON' ? '对象数组始终使用对象键作表头；二维数组按此开关处理。' : '切换后会重新识别字段，已有映射和预检查需要重新确认。'}><Switch aria-label="文件首行为表头" checked={value.hasHeader} disabled={disabled} onCheckedChange={hasHeader => change({ ...value, hasHeader })} /></FieldRow>
        {text && <FieldRow label="文件编码"><Select label="文件编码" value={value.encoding} disabled={disabled} options={[['utf-8', 'UTF-8'], ['utf-16le', 'UTF-16 LE'], ['utf-16be', 'UTF-16 BE'], ['gb18030', 'GB18030 / GBK']].map(([id, label]) => ({ value: id, label }))} onValueChange={encoding => change({ ...value, encoding })} /></FieldRow>}
        {(fileType === 'CSV' || fileType === 'TXT') && <FieldRow label="分隔符"><Select label="文件分隔符" value={value.delimiter} disabled={disabled} options={[[',', '逗号 ,'], ['\t', '制表符 Tab'], [';', '分号 ;'], ['|', '竖线 |']].map(([id, label]) => ({ value: id, label }))} onValueChange={delimiter => change({ ...value, delimiter })} /></FieldRow>}
        {fileType === 'JSON' && <p className="muted">支持非空对象数组或二维数组；对象字段合并为列，嵌套对象和数组保留为 JSON 文本。</p>}
    </div>;
}
