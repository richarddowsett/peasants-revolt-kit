export type TableAlignment = 'left' | 'center' | 'right';

export type MarkdownInlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: MarkdownInlineNode[] }
  | { type: 'em'; children: MarkdownInlineNode[] }
  | { type: 'del'; children: MarkdownInlineNode[] }
  | { type: 'code'; value: string }
  | { type: 'link'; href: string; children: MarkdownInlineNode[] }
  | { type: 'image'; src: string; alt: string };

export type MarkdownBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: MarkdownInlineNode[] }
  | { type: 'paragraph'; lines: MarkdownInlineNode[][] }
  | { type: 'unordered_list'; items: MarkdownInlineNode[][] }
  | { type: 'ordered_list'; items: MarkdownInlineNode[][] }
  | { type: 'blockquote'; blocks: MarkdownBlockNode[] }
  | { type: 'code_block'; code: string }
  | { type: 'hr' }
  | {
      type: 'table';
      headers: MarkdownInlineNode[][];
      alignments: TableAlignment[];
      rows: MarkdownInlineNode[][][];
    };

function hasWhitespaceOrControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f || /\s/.test(value[i])) {
      return true;
    }
  }
  return false;
}

export function sanitizePreviewLinkUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || hasWhitespaceOrControlChars(trimmed)) {
    return null;
  }
  if (/^(?:https?:\/\/|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function sanitizePreviewImageUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || hasWhitespaceOrControlChars(trimmed)) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

const EMPHASIS_PATTERN =
  /(\*\*\*(.+?)\*\*\*)|((?:^|(?<=[\s(]))___(.+?)___(?=$|[\s.,!?:;)]))|(\*\*(.+?)\*\*)|((?:^|(?<=[\s(]))__(.+?)__(?=$|[\s.,!?:;)]))|(\*([^*\n]+?)\*)|((?:^|(?<=[\s(]))_([^_\n]+?)_(?=$|[\s.,!?:;)]))|(~~(.+?)~~)/;

export function parseBasicEmphasisNodes(text: string): MarkdownInlineNode[] {
  if (!text) return [];
  const nodes: MarkdownInlineNode[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    const match = EMPHASIS_PATTERN.exec(remaining);
    if (!match || match.index === undefined) {
      nodes.push({ type: 'text', value: remaining });
      break;
    }

    if (match.index > 0) {
      nodes.push({ type: 'text', value: remaining.slice(0, match.index) });
    }

    if (match[1]) {
      nodes.push({
        type: 'strong',
        children: [{ type: 'em', children: parseBasicEmphasisNodes(match[2]) }],
      });
    } else if (match[3]) {
      nodes.push({
        type: 'strong',
        children: [{ type: 'em', children: parseBasicEmphasisNodes(match[4]) }],
      });
    } else if (match[5]) {
      nodes.push({
        type: 'strong',
        children: parseBasicEmphasisNodes(match[6]),
      });
    } else if (match[7]) {
      nodes.push({
        type: 'strong',
        children: parseBasicEmphasisNodes(match[8]),
      });
    } else if (match[9]) {
      nodes.push({
        type: 'em',
        children: parseBasicEmphasisNodes(match[10]),
      });
    } else if (match[11]) {
      nodes.push({
        type: 'em',
        children: parseBasicEmphasisNodes(match[12]),
      });
    } else if (match[13]) {
      nodes.push({
        type: 'del',
        children: parseBasicEmphasisNodes(match[14]),
      });
    }

    remaining = remaining.slice(match.index + match[0].length);
  }

  return nodes;
}

const INLINE_SPECIAL_PATTERN =
  /(`([^`\n]+)`)|(!\[([^\]]*)\]\(([^)\n]+)\))|(\[([^\]]+)\]\(([^)\n]+)\))|(<(https?:\/\/[^\s<>]+)>)|(<([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})>)|((?:^|(?<=[\s(]))(https?:\/\/[^\s<]+))/i;

export function parseInlineMarkdown(rawInput: string): MarkdownInlineNode[] {
  if (!rawInput) return [];
  const nodes: MarkdownInlineNode[] = [];
  let remaining = rawInput;

  while (remaining.length > 0) {
    const match = INLINE_SPECIAL_PATTERN.exec(remaining);
    if (!match || match.index === undefined) {
      nodes.push(...parseBasicEmphasisNodes(remaining));
      break;
    }

    if (match.index > 0) {
      nodes.push(...parseBasicEmphasisNodes(remaining.slice(0, match.index)));
    }

    let consumedLength = match[0].length;

    if (match[1]) {
      // Inline code `code`
      nodes.push({ type: 'code', value: match[2] });
    } else if (match[3]) {
      // Image ![alt](url)
      const alt = match[4] || '';
      const safeSrc = sanitizePreviewImageUrl(match[5]);
      if (safeSrc) {
        nodes.push({ type: 'image', src: safeSrc, alt });
      } else if (alt) {
        nodes.push({ type: 'text', value: alt });
      }
    } else if (match[6]) {
      // Link [label](url)
      const labelNodes = parseBasicEmphasisNodes(match[7]);
      const safeHref = sanitizePreviewLinkUrl(match[8]);
      if (safeHref) {
        nodes.push({ type: 'link', href: safeHref, children: labelNodes });
      } else {
        nodes.push(...labelNodes);
      }
    } else if (match[9]) {
      // Angle-bracket URL <https://...>
      const url = match[10];
      const safeHref = sanitizePreviewLinkUrl(url);
      if (safeHref) {
        nodes.push({
          type: 'link',
          href: safeHref,
          children: [{ type: 'text', value: url }],
        });
      } else {
        nodes.push({ type: 'text', value: match[0] });
      }
    } else if (match[11]) {
      // Angle-bracket email <user@domain.tld>
      const addr = match[12];
      const safeHref = sanitizePreviewLinkUrl(`mailto:${addr}`);
      if (safeHref) {
        nodes.push({
          type: 'link',
          href: safeHref,
          children: [{ type: 'text', value: addr }],
        });
      } else {
        nodes.push({ type: 'text', value: addr });
      }
    } else if (match[13]) {
      // Bare URL https://... (keep trailing punctuation outside the link)
      let candidate = match[14];
      const trailingMatch = candidate.match(/([.,!?:;)]+)$/);
      if (trailingMatch) {
        const trailing = trailingMatch[1];
        candidate = candidate.slice(0, -trailing.length);
        consumedLength -= trailing.length;
      }
      const safeHref = sanitizePreviewLinkUrl(candidate);
      if (safeHref) {
        nodes.push({
          type: 'link',
          href: safeHref,
          children: [{ type: 'text', value: candidate }],
        });
      } else {
        nodes.push({ type: 'text', value: candidate });
      }
    }

    remaining = remaining.slice(match.index + consumedLength);
  }

  return nodes;
}

const TABLE_DELIMITER_REGEX =
  /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|')) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.split('|').map((cell) => cell.trim());
}

function parseTableAlignments(delimiterLine: string): TableAlignment[] {
  return splitTableRow(delimiterLine).map((cell) => {
    const startsColon = cell.startsWith(':');
    const endsColon = cell.endsWith(':');
    if (startsColon && endsColon) return 'center';
    if (endsColon) return 'right';
    return 'left';
  });
}

function isHorizontalRule(line: string): boolean {
  return /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);
}

function isFencedCodeStart(line: string): boolean {
  return /^\s*```/.test(line);
}

function isHeadingLine(line: string): boolean {
  return /^\s*#{1,4}\s+.+/.test(line);
}

function isBlockquoteLine(line: string): boolean {
  return /^\s*>\s?/.test(line);
}

function isUnorderedListLine(line: string): boolean {
  return /^\s*[-*+]\s+.+/.test(line) && !isHorizontalRule(line);
}

function isOrderedListLine(line: string): boolean {
  return /^\s*\d+\.\s+.+/.test(line);
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  return lines[index].includes('|') && TABLE_DELIMITER_REGEX.test(lines[index + 1]);
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlockNode[] {
  const normalized = (markdown || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    return [];
  }

  const lines = normalized.split('\n');
  const blocks: MarkdownBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // 1. Fenced code block
    if (isFencedCodeStart(line)) {
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !isFencedCodeStart(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && isFencedCodeStart(lines[i])) {
        i++;
      }
      blocks.push({ type: 'code_block', code: codeLines.join('\n') });
      continue;
    }

    // 2. Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // 3. ATX Heading (# - ####)
    const headingMatch = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({
        type: 'heading',
        level,
        children: parseInlineMarkdown(headingMatch[2]),
      });
      i++;
      continue;
    }

    // 4. GFM Table
    if (isTableStart(lines, i)) {
      const headerCells = splitTableRow(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;

      const rows: MarkdownInlineNode[][][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const rawRow = splitTableRow(lines[i]);
        rows.push(
          headerCells.map((_h, colIdx) => parseInlineMarkdown(rawRow[colIdx] ?? ''))
        );
        i++;
      }

      blocks.push({
        type: 'table',
        headers: headerCells.map((cell) => parseInlineMarkdown(cell)),
        alignments,
        rows,
      });
      continue;
    }

    // 5. Blockquote
    if (isBlockquoteLine(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && isBlockquoteLine(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push({
        type: 'blockquote',
        blocks: parseMarkdownBlocks(quoteLines.join('\n')),
      });
      continue;
    }

    // 6. Unordered list
    if (isUnorderedListLine(line)) {
      const items: MarkdownInlineNode[][] = [];
      while (i < lines.length && isUnorderedListLine(lines[i])) {
        items.push(parseInlineMarkdown(lines[i].replace(/^\s*[-*+]\s+/, '')));
        i++;
      }
      blocks.push({ type: 'unordered_list', items });
      continue;
    }

    // 7. Ordered list
    if (isOrderedListLine(line)) {
      const items: MarkdownInlineNode[][] = [];
      while (i < lines.length && isOrderedListLine(lines[i])) {
        items.push(parseInlineMarkdown(lines[i].replace(/^\s*\d+\.\s+/, '')));
        i++;
      }
      blocks.push({ type: 'ordered_list', items });
      continue;
    }

    // 8. Paragraph (preserving soft line breaks)
    const paragraphLines: MarkdownInlineNode[][] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !isFencedCodeStart(lines[i]) &&
      !isHorizontalRule(lines[i]) &&
      !isHeadingLine(lines[i]) &&
      !isBlockquoteLine(lines[i]) &&
      !isUnorderedListLine(lines[i]) &&
      !isOrderedListLine(lines[i]) &&
      !isTableStart(lines, i)
    ) {
      paragraphLines.push(parseInlineMarkdown(lines[i]));
      i++;
    }
    blocks.push({ type: 'paragraph', lines: paragraphLines });
  }

  return blocks;
}
