import { ClubEvent } from '../entities/ClubEvent';

export function escapeHtml(input: string): string {
  return (input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hasWhitespaceOrControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f || /\s/.test(value[i])) {
      return true;
    }
  }
  return false;
}

export function sanitizeLinkUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || hasWhitespaceOrControlChars(trimmed)) {
    return null;
  }
  if (/^(?:https?:\/\/|mailto:)/i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return null;
}

export function sanitizeImageUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || hasWhitespaceOrControlChars(trimmed)) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return null;
}

function formatBasicEmphasis(escapedText: string): string {
  let result = escapedText;

  // Bold + Italic (***text*** or ___text___)
  result = result.replace(
    /\*\*\*(.+?)\*\*\*/g,
    '<strong style="font-weight:700;color:#0f172a;"><em>$1</em></strong>'
  );
  result = result.replace(
    /(^|[\s(])___(.+?)___(?=$|[\s.,!?:;)])/g,
    '$1<strong style="font-weight:700;color:#0f172a;"><em>$2</em></strong>'
  );

  // Bold (**text** or __text__)
  result = result.replace(
    /\*\*(.+?)\*\*/g,
    '<strong style="font-weight:700;color:#0f172a;">$1</strong>'
  );
  result = result.replace(
    /(^|[\s(])__(.+?)__(?=$|[\s.,!?:;)])/g,
    '$1<strong style="font-weight:700;color:#0f172a;">$2</strong>'
  );

  // Italic (*text* or _text_)
  result = result.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
  result = result.replace(/(^|[\s(])_([^_\n]+?)_(?=$|[\s.,!?:;)])/g, '$1<em>$2</em>');

  // Strikethrough (~~text~~)
  result = result.replace(/~~(.+?)~~/g, '<del style="color:#64748b;">$1</del>');

  return result;
}

export function renderInlineMarkdown(rawInput: string): string {
  const cleanInput = (rawInput || '').replace(/[\uE000\uE001]/g, '');
  const tokens: string[] = [];
  const createToken = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\uE000MDTOK_${idx}\uE001`;
  };

  let working = cleanInput;

  // 1. Inline code spans `code`
  working = working.replace(/`([^`\n]+)`/g, (_match, code: string) =>
    createToken(
      `<code style="background-color:#f1f5f9;color:#0f172a;padding:2px 6px;border-radius:6px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:0.9em;">${escapeHtml(
        code
      )}</code>`
    )
  );

  // 2. Images ![alt](url)
  working = working.replace(/!\[([^\]]*)\]\(([^)\n]+)\)/g, (_match, alt: string, url: string) => {
    const safeSrc = sanitizeImageUrl(url);
    if (!safeSrc) {
      return alt ? escapeHtml(alt) : '';
    }
    return createToken(
      `<img src="${safeSrc}" alt="${escapeHtml(
        alt
      )}" style="max-width:100%;height:auto;border-radius:12px;display:block;margin:14px 0;" />`
    );
  });

  // 3. Standard links [label](url)
  working = working.replace(/\[([^\]]+)\]\(([^)\n]+)\)/g, (_match, label: string, url: string) => {
    const formattedLabel = formatBasicEmphasis(escapeHtml(label));
    const safeHref = sanitizeLinkUrl(url);
    if (!safeHref) {
      return createToken(formattedLabel);
    }
    return createToken(
      `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:#525e3e;font-weight:700;text-decoration:underline;">${formattedLabel}</a>`
    );
  });

  // 4. Angle-bracket URL autolinks <https://...>
  working = working.replace(/<(https?:\/\/[^\s<>]+)>/gi, (_match, url: string) => {
    const safeHref = sanitizeLinkUrl(url);
    if (!safeHref) {
      return escapeHtml(`<${url}>`);
    }
    return createToken(
      `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:#525e3e;font-weight:700;text-decoration:underline;">${escapeHtml(
        url
      )}</a>`
    );
  });

  // 5. Angle-bracket email autolinks <runner@example.com>
  working = working.replace(
    /<([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})>/g,
    (_match, addr: string) => {
      const safeHref = sanitizeLinkUrl(`mailto:${addr}`);
      if (!safeHref) {
        return escapeHtml(addr);
      }
      return createToken(
        `<a href="${safeHref}" style="color:#525e3e;font-weight:700;text-decoration:underline;">${escapeHtml(
          addr
        )}</a>`
      );
    }
  );

  // 6. Escape all remaining raw HTML characters so raw tags (<script>, <img onerror=...>) cannot execute
  working = escapeHtml(working);

  // 7. Auto-link bare http(s) URLs in escaped text
  working = working.replace(
    /(^|[\s(])(https?:\/\/[^\s<]+)/gi,
    (fullMatch, prefix: string, rawCandidate: string) => {
      // Unescape &amp; temporarily for URL validation while keeping trailing punctuation outside the link
      let candidate = rawCandidate;
      let trailing = '';
      const trailingMatch = candidate.match(/([.,!?:;)]+)$/);
      if (trailingMatch) {
        trailing = trailingMatch[1];
        candidate = candidate.slice(0, -trailing.length);
      }
      const unescapedCandidate = candidate.replace(/&amp;/g, '&');
      const safeHref = sanitizeLinkUrl(unescapedCandidate);
      if (!safeHref) {
        return fullMatch;
      }
      const linkToken = createToken(
        `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:#525e3e;font-weight:700;text-decoration:underline;">${escapeHtml(
          unescapedCandidate
        )}</a>`
      );
      return `${prefix}${linkToken}${trailing}`;
    }
  );

  // 8. Format bold / italic / strikethrough
  working = formatBasicEmphasis(working);

  // 9. Restore placeholders (loop twice in case link labels held inline code tokens)
  let restored = working;
  for (let pass = 0; pass < 2; pass++) {
    restored = restored.replace(/\uE000MDTOK_(\d+)\uE001/g, (_m, idxStr: string) => {
      const idx = Number(idxStr);
      return tokens[idx] ?? '';
    });
  }

  return restored;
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

function parseTableAlignments(delimiterLine: string): Array<'left' | 'center' | 'right'> {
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
  const headerLine = lines[index];
  const delimiterLine = lines[index + 1];
  return headerLine.includes('|') && TABLE_DELIMITER_REGEX.test(delimiterLine);
}

/**
 * Converts GitHub-Flavored Markdown into email-safe, inline-styled HTML
 * with all raw HTML tags neutralized.
 */
export function renderMarkdownToEmailHtml(markdown: string): string {
  const normalized = (markdown || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    return '';
  }

  const lines = normalized.split('\n');
  const blocks: string[] = [];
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
      blocks.push(
        `<pre style="margin:0 0 16px 0;padding:14px 16px;background-color:#0f172a;color:#f8fafc;border-radius:12px;overflow-x:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:13px;line-height:1.5;"><code>${escapeHtml(
          codeLines.join('\n')
        )}</code></pre>`
      );
      continue;
    }

    // 2. Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push('<hr style="border:0;border-top:1px solid #e2e8f0;margin:24px 0;" />');
      i++;
      continue;
    }

    // 3. ATX Heading (# - ####)
    const headingMatch = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInlineMarkdown(headingMatch[2]);
      const stylesByLevel: Record<number, string> = {
        1: 'margin:20px 0 12px 0;font-size:22px;font-weight:900;line-height:1.3;color:#0f172a;',
        2: 'margin:18px 0 10px 0;font-size:19px;font-weight:800;line-height:1.35;color:#0f172a;',
        3: 'margin:16px 0 8px 0;font-size:16px;font-weight:800;line-height:1.4;color:#0f172a;',
        4: 'margin:14px 0 6px 0;font-size:15px;font-weight:700;line-height:1.4;color:#334155;',
      };
      blocks.push(`<h${level} style="${stylesByLevel[level]}">${content}</h${level}>`);
      i++;
      continue;
    }

    // 4. GFM Table
    if (isTableStart(lines, i)) {
      const headers = splitTableRow(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;

      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }

      const headerCellsHtml = headers
        .map((cell, colIdx) => {
          const align = alignments[colIdx] || 'left';
          return `<th align="${align}" style="text-align:${align};padding:10px 12px;background-color:#f2f5ec;border-bottom:2px solid #d5dec2;color:#0f172a;font-size:13px;font-weight:800;">${renderInlineMarkdown(
            cell
          )}</th>`;
        })
        .join('');

      const bodyRowsHtml = bodyRows
        .map((row) => {
          const cells = headers
            .map((_h, colIdx) => {
              const align = alignments[colIdx] || 'left';
              const val = row[colIdx] ?? '';
              return `<td align="${align}" style="text-align:${align};padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#334155;font-size:14px;">${renderInlineMarkdown(
                val
              )}</td>`;
            })
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');

      blocks.push(
        `<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 0 18px 0;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;"><thead><tr>${headerCellsHtml}</tr></thead><tbody>${bodyRowsHtml}</tbody></table>`
      );
      continue;
    }

    // 5. Blockquote
    if (isBlockquoteLine(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && isBlockquoteLine(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const innerHtml = renderMarkdownToEmailHtml(quoteLines.join('\n'));
      blocks.push(
        `<blockquote style="margin:0 0 16px 0;padding:12px 16px;border-left:4px solid #525e3e;background-color:#f8faf5;border-radius:0 10px 10px 0;color:#334155;">${innerHtml}</blockquote>`
      );
      continue;
    }

    // 6. Unordered list
    if (isUnorderedListLine(line)) {
      const items: string[] = [];
      while (i < lines.length && isUnorderedListLine(lines[i])) {
        const itemText = lines[i].replace(/^\s*[-*+]\s+/, '');
        items.push(
          `<li style="margin:0 0 6px 0;line-height:1.6;">${renderInlineMarkdown(itemText)}</li>`
        );
        i++;
      }
      blocks.push(
        `<ul style="margin:0 0 16px 0;padding-left:22px;font-size:15px;color:#334155;">${items.join(
          ''
        )}</ul>`
      );
      continue;
    }

    // 7. Ordered list
    if (isOrderedListLine(line)) {
      const items: string[] = [];
      while (i < lines.length && isOrderedListLine(lines[i])) {
        const itemText = lines[i].replace(/^\s*\d+\.\s+/, '');
        items.push(
          `<li style="margin:0 0 6px 0;line-height:1.6;">${renderInlineMarkdown(itemText)}</li>`
        );
        i++;
      }
      blocks.push(
        `<ol style="margin:0 0 16px 0;padding-left:22px;font-size:15px;color:#334155;">${items.join(
          ''
        )}</ol>`
      );
      continue;
    }

    // 8. Paragraph (preserve soft line breaks as <br />)
    const paragraphLines: string[] = [];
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
      paragraphLines.push(renderInlineMarkdown(lines[i]));
      i++;
    }
    blocks.push(
      `<p style="margin:0 0 16px 0;font-size:15px;line-height:1.65;color:#334155;">${paragraphLines.join(
        '<br />\n'
      )}</p>`
    );
  }

  return blocks.join('\n');
}

export function formatBroadcastEventDateTime(isoOrDateStr: string): string {
  if (!isoOrDateStr) return 'Date & Time TBA';
  const parsed = new Date(isoOrDateStr);
  if (Number.isNaN(parsed.getTime())) return isoOrDateStr;
  return parsed.toLocaleString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface BuildEventBroadcastEmailHtmlOptions {
  event: ClubEvent;
  subject: string;
  markdownBody: string;
  includeEventDetails: boolean;
  logoMode: 'email_delivery' | 'browser_preview';
  hasInlineLogo?: boolean;
}

export function buildEventBroadcastEmailHtml(
  options: BuildEventBroadcastEmailHtmlOptions
): string {
  const {
    event,
    subject,
    markdownBody,
    includeEventDetails,
    logoMode,
    hasInlineLogo = false,
  } = options;

  const customLogoUrl = sanitizeImageUrl(event.logoUrl || '');
  let logoSrc: string;
  if (customLogoUrl) {
    logoSrc = customLogoUrl;
  } else if (logoMode === 'browser_preview') {
    logoSrc = '/logo.png';
  } else if (hasInlineLogo) {
    logoSrc = 'cid:club-logo';
  } else {
    logoSrc = 'https://peasants-running-kit.store/logo.png';
  }

  const escapedTitle = escapeHtml(event.title);
  const escapedSubject = escapeHtml(subject);
  const formattedDate = escapeHtml(formatBroadcastEventDateTime(event.startDate));
  const escapedLocation = escapeHtml(event.address || 'Venue TBA');
  const renderedBodyHtml = renderMarkdownToEmailHtml(markdownBody);

  const eventDetailsSection = includeEventDetails
    ? `
              <!-- Event Details Summary Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f2f5ec;border:1px solid #d5dec2;border-radius:14px;padding:18px;margin-bottom:24px;">
                <tr>
                  <td style="padding-bottom:10px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#525e3e;letter-spacing:0.8px;">Date &amp; Time</div>
                    <div style="font-size:15px;font-weight:800;color:#0f172a;margin-top:2px;">${formattedDate}</div>
                  </td>
                </tr>
                <tr>
                  <td>
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#525e3e;letter-spacing:0.8px;">Location</div>
                    <div style="font-size:15px;font-weight:800;color:#0f172a;margin-top:2px;">${escapedLocation}</div>
                  </td>
                </tr>
              </table>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapedSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
          <!-- Club Header -->
          <tr>
            <td align="center" style="background-color:#525e3e;padding:28px 24px;color:#ffffff;">
              <img src="${logoSrc}" alt="Peasants Revolt Running Club Logo" width="76" height="76" style="display:block;border-radius:50%;background-color:#ffffff;padding:4px;margin-bottom:12px;object-fit:contain;" />
              <div style="font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#d9e2c6;margin-bottom:4px;">
                Peasants Revolt Running Club
              </div>
              <h1 style="margin:0;font-size:24px;font-weight:900;color:#ffffff;line-height:1.25;">
                ${escapedTitle}
              </h1>
            </td>
          </tr>

          <!-- Message Content -->
          <tr>
            <td style="padding:28px 28px 16px 28px;">${eventDetailsSection}
              <div style="font-size:15px;line-height:1.65;color:#334155;">
                ${renderedBodyHtml}
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="background-color:#0f172a;padding:18px 24px;color:#94a3b8;font-size:12px;">
              Peasants Revolt Running Club &bull; Brentwood<br />
              <a href="https://www.instagram.com/prrcbrentwood/" style="color:#9ba582;text-decoration:none;font-weight:700;">@prrcbrentwood</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
