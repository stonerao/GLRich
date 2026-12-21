import { createElement, memo, useMemo, type ReactNode } from 'react';
import { Lexer, type MarkedToken, type Token } from 'marked';

function entities(text: string): string {
    return text.replace(/&(?:#[xX][\da-fA-F]+|#\d+|[a-zA-Z][a-zA-Z\d]+);/g, entity => {
        const decoder = document.createElement('textarea');
        decoder.innerHTML = entity;
        return decoder.value;
    });
}
function address(text: string, image = false): string | undefined {
    const href = entities(text).trim();
    try { const url = new URL(href, 'https://markdown.invalid/'); return ['http:', 'https:', ...(image ? [] : ['mailto:'])].includes(url.protocol) ? href : undefined; } catch { return undefined; }
}
function render(tokens: Token[]): ReactNode[] {
    return tokens.map((entry, key) => {
        const token = entry as MarkedToken;
        switch (token.type) {
            case 'space': case 'def': return null;
            case 'heading': return createElement('h' + token.depth, { key }, render(token.tokens));
            case 'paragraph': return <p key={key}>{render(token.tokens)}</p>;
            case 'blockquote': return <blockquote key={key}>{render(token.tokens)}</blockquote>;
            case 'code': return <pre key={key}><code>{token.text}</code></pre>;
            case 'codespan': return <code key={key}>{token.text}</code>;
            case 'strong': return <strong key={key}>{render(token.tokens)}</strong>;
            case 'em': return <em key={key}>{render(token.tokens)}</em>;
            case 'del': return <del key={key}>{render(token.tokens)}</del>;
            case 'br': return <br key={key} />;
            case 'hr': return <hr key={key} />;
            case 'html': return token.text;
            case 'text': return token.tokens ? <span key={key}>{render(token.tokens)}</span> : entities(token.text);
            case 'escape': return token.text;
            case 'link': {
                const href = address(token.href), children = render(token.tokens);
                return href ? <a key={key} href={href} title={token.title || undefined} target="_blank" rel="noopener noreferrer">{children}</a> : <span key={key}>{children}</span>;
            }
            case 'image': {
                const src = address(token.href, true), alt = entities(token.text);
                return src ? <img key={key} src={src} alt={alt} title={token.title || undefined} loading="lazy" /> : <span key={key}>{alt}</span>;
            }
            case 'list': {
                const children = token.items.map((item, index) => <li key={index}>{item.task && <span role="img" aria-label={item.checked ? '已完成' : '未完成'}>{item.checked ? '☑ ' : '☐ '}</span>}{render(item.tokens)}</li>);
                return token.ordered ? <ol key={key} start={token.start || undefined}>{children}</ol> : <ul key={key}>{children}</ul>;
            }
            case 'table': return <div key={key} className="react-agent-markdown-table"><table><thead><tr>{token.header.map((cell, index) => <th key={index} style={{ textAlign: cell.align || undefined }}>{render(cell.tokens)}</th>)}</tr></thead><tbody>{token.rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column} style={{ textAlign: cell.align || undefined }}>{render(cell.tokens)}</td>)}</tr>)}</tbody></table></div>;
            default: return token.raw;
        }
    });
}
export const AgentMarkdown = memo(function AgentMarkdown({ content }: { content: string }) {
    const children = useMemo(() => render(Lexer.lex(content, { gfm: true, breaks: true })), [content]);
    return <div className="react-agent-markdown">{children}</div>;
});
