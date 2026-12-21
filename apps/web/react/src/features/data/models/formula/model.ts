import type { ModelField } from '../../../../api/models';
import { fieldSourceName } from '../graph/relations';
import { quoteSqlIdentifier } from '../sql/identifiers';

export interface FormulaSnippet { label: string; before: string; after?: string; replace?: boolean }

export function formulaGroups(sourceType = ''): { label: string; snippets: FormulaSnippet[] }[] {
    const type = sourceType.toUpperCase(), mssql = type === 'SQLSERVER', mysql = ['MYSQL', 'GBASE', 'EXCEL', 'CSV'].includes(type);
    const call = (label: string, name = label): FormulaSnippet => ({ label, before: name + '(', after: ')' });
    return [
        { label: '聚合', snippets: [call('SUM'), call('AVG'), { label: 'COUNT(*)', before: 'COUNT(*)', replace: true }, { label: 'COUNT DISTINCT', before: 'COUNT(DISTINCT ', after: ')' }, call('MAX'), call('MIN'), call('总体标准差', mssql ? 'STDEVP' : 'STDDEV_POP'), call('样本标准差', mssql ? 'STDEV' : 'STDDEV_SAMP'), call('总体方差', mssql ? 'VARP' : 'VAR_POP'), call('样本方差', mssql ? 'VAR' : 'VAR_SAMP')] },
        { label: '数学', snippets: [...[' + ', ' - ', ' * ', ' / '].map(operator => ({ label: operator.trim(), before: operator, replace: true })), { label: 'POWER', before: 'POWER(', after: ', 2)' }, call('LOG'), call('ABS'), call('向上取整', mssql ? 'CEILING' : 'CEIL'), call('FLOOR'), { label: 'ROUND', before: 'ROUND(', after: ', 2)' }] },
        { label: '逻辑', snippets: [...[' > ', ' = ', ' AND ', ' OR '].map(operator => ({ label: operator.trim(), before: operator, replace: true })), { label: 'NOT', before: 'NOT (', after: ')' }, { label: 'IS NULL', before: '', after: ' IS NULL' }] },
        { label: '字符串', snippets: [{ label: 'SUBSTRING', before: 'SUBSTRING(', after: ', 1, 5)' }, call('长度', mssql ? 'LEN' : 'LENGTH'), { label: 'REPLACE', before: 'REPLACE(', after: ", '', '')" }, call('UPPER'), call('LOWER')] },
        { label: '类型转换', snippets: [{ label: '字符串', before: 'CAST(', after: mysql ? ' AS CHAR)' : mssql ? ' AS VARCHAR(255))' : ' AS VARCHAR)' }, { label: '小数', before: 'CAST(', after: ' AS DECIMAL)' }, { label: '整数', before: 'CAST(', after: mysql ? ' AS SIGNED)' : ' AS INTEGER)' }] },
        { label: '条件', snippets: [{ label: 'CASE', before: 'CASE WHEN ', after: ' THEN  ELSE  END' }, { label: 'COALESCE', before: 'COALESCE(', after: ', 0)' }, ...(mysql ? [{ label: 'IF', before: 'IF(', after: ', , )' }] : [])] },
        { label: '日期', snippets: mysql ? [{ label: '格式化日期', before: 'DATE_FORMAT(', after: ", '%Y-%m-%d')" }, { label: '解析日期', before: 'STR_TO_DATE(', after: ", '%Y-%m-%d')" }] : mssql ? [{ label: '格式化日期', before: 'FORMAT(', after: ", 'yyyy-MM-dd')" }, { label: '解析日期', before: 'CAST(', after: ' AS DATE)' }] : [{ label: '格式化日期', before: 'TO_CHAR(', after: ", 'YYYY-MM-DD')" }, { label: '解析日期', before: 'TO_DATE(', after: ", 'YYYY-MM-DD')" }] }
    ];
}

export function formulaFieldReference(field: ModelField, factTable = '', sourceType = '') {
    if (field.isCalculated || field.fieldType === 'CALCULATED') return quoteSqlIdentifier(field.fieldName, sourceType);
    const table = field.sourceTable || factTable, column = fieldSourceName(field, factTable);
    return table ? quoteSqlIdentifier(table, sourceType) + '.' + quoteSqlIdentifier(column, sourceType) : quoteSqlIdentifier(column, sourceType);
}

export function insertFormula(value: string, start: number, end: number, snippet: FormulaSnippet) {
    const selected = snippet.replace ? '' : value.slice(start, end), after = snippet.after || '';
    return { value: value.slice(0, start) + snippet.before + selected + after + value.slice(end),
        cursor: start + snippet.before.length + (selected ? selected.length + after.length : 0) };
}
