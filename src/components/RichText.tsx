import type { ReactNode } from 'react';

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith('**')) {
      nodes.push(<strong key={`${keyPrefix}-b-${index}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<code key={`${keyPrefix}-c-${index}`}>{token.slice(1, -1)}</code>);
    }
    lastIndex = match.index + token.length;
    index += 1;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export function RichText({ content, className = '' }: { content: string; className?: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushList = (key: string) => {
    if (!list) return;
    const Tag = list.ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag key={key} className={list.ordered ? 'rt-ol' : 'rt-ul'}>
        {list.items.map((item, i) => (
          <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
        ))}
      </Tag>,
    );
    list = null;
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    const key = `rt-${i}`;
    if (!line) {
      flushList(`${key}-list`);
      return;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      flushList(`${key}-list`);
      const level = heading[1].length;
      const text = heading[2];
      blocks.push(
        <p key={key} className={`rt-heading rt-h${level}`}>
          {renderInline(text, key)}
        </p>,
      );
      return;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flushList(`${key}-list`);
      blocks.push(
        <blockquote key={key}>{renderInline(quote[1], key)}</blockquote>,
      );
      return;
    }
    const ordered = /^\d+[.、]\s+(.*)$/.exec(line);
    if (ordered) {
      if (!list || !list.ordered) {
        flushList(`${key}-list`);
        list = { ordered: true, items: [] };
      }
      list.items.push(ordered[1]);
      return;
    }
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    if (bullet) {
      if (!list || list.ordered) {
        flushList(`${key}-list`);
        list = { ordered: false, items: [] };
      }
      list.items.push(bullet[1]);
      return;
    }
    flushList(`${key}-list`);
    blocks.push(<p key={key}>{renderInline(line, key)}</p>);
  });
  flushList('rt-final-list');

  return <div className={`rich-text ${className}`.trim()}>{blocks}</div>;
}
