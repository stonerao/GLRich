import { tokenizer, type Token } from 'acorn';

export type JsonNode =
  | { kind: 'object'; fields: Map<string, JsonNode>; end: number }
  | { kind: 'array'; items: JsonNode[]; end: number }
  | { kind: 'string'; value: string; start: number; end: number }
  | { kind: 'scalar' };

export type TextEdit = { start: number; end: number; value: string };

export function parseJsonPositions(content: string): JsonNode {
  const tokens = tokenizer(content, { ecmaVersion: 'latest' });
  const next = () => tokens.getToken();
  const tokenString = (token: Token) =>
    JSON.parse(content.slice(token.start, token.end)) as string;
  const read = (token: Token): JsonNode => {
    const label = token.type.label;
    if (label === '{') {
      const fields = new Map<string, JsonNode>();
      let key = next();
      while (key.type.label !== '}') {
        if (key.type.label !== 'string' || next().type.label !== ':')
          throw new SyntaxError('Invalid object');
        fields.set(tokenString(key), read(next()));
        const separator = next();
        if (separator.type.label === '}') return { kind: 'object', fields, end: separator.end };
        if (separator.type.label !== ',')
          throw new SyntaxError('Invalid object separator');
        key = next();
      }
      return { kind: 'object', fields, end: key.end };
    }
    if (label === '[') {
      const items: JsonNode[] = [];
      let item = next();
      while (item.type.label !== ']') {
        items.push(read(item));
        const separator = next();
        if (separator.type.label === ']') return { kind: 'array', items, end: separator.end };
        if (separator.type.label !== ',')
          throw new SyntaxError('Invalid array separator');
        item = next();
      }
      return { kind: 'array', items, end: item.end };
    }
    if (label === 'string')
      return {
        kind: 'string',
        value: tokenString(token),
        start: token.start,
        end: token.end,
      };
    if (label === '+/-') next();
    return { kind: 'scalar' };
  };
  return read(next());
}

export function field(
  node: JsonNode | undefined,
  name: string,
): JsonNode | undefined {
  return node?.kind === 'object' ? node.fields.get(name) : undefined;
}

export function items(node: JsonNode | undefined): JsonNode[] {
  return node?.kind === 'array' ? node.items : [];
}

export function string(node: JsonNode | undefined): string {
  return node?.kind === 'string' ? node.value : '';
}

export function applyTextEdits(content: string, edits: TextEdit[]): string {
  return edits
    .sort((a, b) => b.start - a.start)
    .reduce(
      (result, edit) =>
        result.slice(0, edit.start) +
        JSON.stringify(edit.value) +
        result.slice(edit.end),
      content,
    );
}
