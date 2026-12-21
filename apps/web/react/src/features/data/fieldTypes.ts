const numericTypes = /^(?:TINYINT|SMALLINT|MEDIUMINT|BIGINT|INT(?:2|4|8|16|32|64)?|INTEGER|UINT(?:2|4|8|16|32|64)?|NUMBER|NUMERIC|DECIMAL|DEC|FLOAT(?:4|8)?|DOUBLE|REAL|MONEY|SMALLMONEY|BINARY_FLOAT|BINARY_DOUBLE|SMALLSERIAL|SERIAL|BIGSERIAL)$/;

export function numericType(type?: unknown) {
    return numericTypes.test(String(type || '').trim().toUpperCase().split(/[\s(]/, 1)[0]);
}
