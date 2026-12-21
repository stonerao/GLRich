export function quoteSqlIdentifier(name: string, type = '') {
    const dialect = type.toUpperCase();
    return ['SQLSERVER', 'MSSQL'].includes(dialect) ? '[' + name.replace(/]/g, ']]') + ']' : ['MYSQL', 'GBASE', 'EXCEL', 'CSV', 'API'].includes(dialect) ? '`' + name.replace(/`/g, '``') + '`' : '"' + name.replace(/"/g, '""') + '"';
}

export function quoteSqlName(name: string, type = '') {
    const dialect = type.toUpperCase();
    if (['POSTGRESQL', 'KINGBASE', 'OSCAR', 'XUGU', 'SQLSERVER', 'MSSQL'].includes(dialect)) {
        const quoted = /^"((?:[^"]|"")*)"\."((?:[^"]|"")*)"$/.exec(name);
        if (quoted && !['SQLSERVER', 'MSSQL'].includes(dialect)) return quoteSqlIdentifier(quoted[1].replace(/""/g, '"'), type) + '.' + quoteSqlIdentifier(quoted[2].replace(/""/g, '"'), type);
        const separator = name.indexOf('.');
        return separator < 0 ? quoteSqlIdentifier(name, type) : quoteSqlIdentifier(name.slice(0, separator), type) + '.' + quoteSqlIdentifier(name.slice(separator + 1), type);
    }
    if (['MYSQL', 'GBASE', 'EXCEL', 'CSV', 'API'].includes(dialect)) return quoteSqlIdentifier(name, type);
    return name.split('.').map(part => quoteSqlIdentifier(part, type)).join('.');
}
