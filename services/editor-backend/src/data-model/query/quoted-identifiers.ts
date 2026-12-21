interface IdentifierToken {
  raw: string;
  value: string;
  quoted: boolean;
  escaped: boolean;
}

function quotedEnd(text: string, start: number, closing: string) {
  let value = '',
    escaped = false;
  for (let index = start + 1; index < text.length; index++) {
    if (text[index] !== closing) {
      value += text[index];
      continue;
    }
    if (text[index + 1] === closing) {
      value += closing;
      escaped = true;
      index++;
      continue;
    }
    return { end: index + 1, value, escaped };
  }
  return null;
}

function mapIdentifiers(
  text: string,
  dialect: string,
  map: (token: IdentifierToken) => string,
) {
  let output = '',
    position = 0;
  while (position < text.length) {
    const start = position,
      char = text[position];
    if (text.startsWith('--', position)) {
      const end = text.indexOf('\n', position);
      position = end < 0 ? text.length : end;
    } else if (text.startsWith('/*', position)) {
      position += 2;
      let depth = 1;
      while (position < text.length && depth) {
        if (text.startsWith('/*', position)) {
          depth++;
          position += 2;
        } else if (text.startsWith('*/', position)) {
          depth--;
          position += 2;
        } else position++;
      }
    } else if (dialect === 'Postgresql' && char === '$') {
      const tag = /^\$(?:[a-zA-Z_]\w*)?\$/.exec(text.slice(position))?.[0];
      if (tag) {
        const end = text.indexOf(tag, position + tag.length);
        position = end < 0 ? text.length : end + tag.length;
      } else position++;
    } else if (char === "'") {
      const backslash =
        dialect === 'Postgresql' && /(?:^|\W)[eE]$/.test(text.slice(0, start));
      position++;
      while (position < text.length) {
        if (backslash && text[position] === '\\') {
          position += 2;
          continue;
        }
        if (text[position++] !== "'") continue;
        if (text[position] === "'") {
          position++;
          continue;
        }
        break;
      }
    } else if (
      char === '"' ||
      char === '`' ||
      (char === '[' && dialect === 'TransactSQL')
    ) {
      const value = quotedEnd(text, position, char === '[' ? ']' : char);
      if (!value) {
        output += text.slice(position);
        break;
      }
      position = value.end;
      output += map({
        raw: text.slice(start, position),
        value: value.value,
        quoted: true,
        escaped: value.escaped,
      });
      continue;
    } else {
      const word = /^[a-zA-Z_]\w*/.exec(text.slice(position))?.[0];
      if (word) {
        position += word.length;
        output += map({
          raw: word,
          value: word,
          quoted: false,
          escaped: false,
        });
        continue;
      }
      position++;
    }
    output += text.slice(start, position);
  }
  return output;
}

export function quotedIdentifierScope(dialect: string, existing: string[]) {
  let prefix = '__model_escaped_';
  while (existing.some((value) => value.includes(prefix))) prefix += '_';
  const names = new Map<string, string>();
  const supported = dialect === 'Postgresql' || dialect === 'TransactSQL';
  return {
    // 解析器不能识别标识符内的重复结束符；只替换标识符，不改字符串或注释。
    protect(text: string) {
      if (!supported) return text;
      return mapIdentifiers(text, dialect, (token) => {
        if (!token.quoted || !token.escaped || token.raw.startsWith('`'))
          return token.raw;
        const key = prefix + names.size + '__';
        names.set(key, token.value);
        return token.raw.startsWith('[') ? `[${key}]` : `"${key}"`;
      });
    },
    resolve(value: string) {
      return names.get(value) ?? value;
    },
    restore(text: string) {
      if (!names.size) return text;
      return mapIdentifiers(text, dialect, (token) => {
        if (!names.has(token.value)) return token.raw;
        const value = names.get(token.value)!;
        return dialect === 'TransactSQL'
          ? '[' + value.replace(/]/g, ']]') + ']'
          : '"' + value.replace(/"/g, '""') + '"';
      });
    },
  };
}
