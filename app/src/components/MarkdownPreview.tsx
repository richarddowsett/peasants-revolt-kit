'use client';

import React, { useMemo } from 'react';
import {
  MarkdownBlockNode,
  MarkdownInlineNode,
  parseMarkdownBlocks,
} from '@/domain/utils/markdownPreview';

interface MarkdownPreviewProps {
  markdown: string;
  emptyPlaceholder?: string;
  className?: string;
  'data-testid'?: string;
}

function renderInlineNodes(nodes: MarkdownInlineNode[]): React.ReactNode {
  return nodes.map((node, idx) => {
    switch (node.type) {
      case 'text':
        return <React.Fragment key={idx}>{node.value}</React.Fragment>;
      case 'strong':
        return (
          <strong key={idx} className="font-bold text-slate-900">
            {renderInlineNodes(node.children)}
          </strong>
        );
      case 'em':
        return (
          <em key={idx} className="italic">
            {renderInlineNodes(node.children)}
          </em>
        );
      case 'del':
        return (
          <del key={idx} className="text-slate-500 line-through">
            {renderInlineNodes(node.children)}
          </del>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded-md font-mono text-[0.9em]"
          >
            {node.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={idx}
            href={node.href}
            target={node.href.startsWith('mailto:') ? undefined : '_blank'}
            rel={node.href.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
            className="text-[#525e3e] font-bold underline hover:text-[#414b31]"
          >
            {renderInlineNodes(node.children)}
          </a>
        );
      case 'image':
        return (
          <img
            key={idx}
            src={node.src}
            alt={node.alt}
            className="max-w-full h-auto rounded-xl block my-3.5"
          />
        );
    }
  });
}

function renderBlockNodes(blocks: MarkdownBlockNode[]): React.ReactNode {
  return blocks.map((block, idx) => {
    switch (block.type) {
      case 'heading': {
        if (block.level === 1) {
          return (
            <h1
              key={idx}
              className="mt-4 mb-3 text-[22px] font-black leading-tight text-slate-900 first:mt-0"
            >
              {renderInlineNodes(block.children)}
            </h1>
          );
        }
        if (block.level === 2) {
          return (
            <h2
              key={idx}
              className="mt-4 mb-2.5 text-[19px] font-extrabold leading-snug text-slate-900 first:mt-0"
            >
              {renderInlineNodes(block.children)}
            </h2>
          );
        }
        if (block.level === 3) {
          return (
            <h3
              key={idx}
              className="mt-3.5 mb-2 text-base font-extrabold leading-snug text-slate-900 first:mt-0"
            >
              {renderInlineNodes(block.children)}
            </h3>
          );
        }
        return (
          <h4
            key={idx}
            className="mt-3 mb-1.5 text-[15px] font-bold leading-snug text-slate-700 first:mt-0"
          >
            {renderInlineNodes(block.children)}
          </h4>
        );
      }

      case 'paragraph':
        return (
          <p
            key={idx}
            className="mb-4 last:mb-0 text-[15px] leading-relaxed text-slate-700"
          >
            {block.lines.map((lineNodes, lineIdx) => (
              <React.Fragment key={lineIdx}>
                {lineIdx > 0 && <br />}
                {renderInlineNodes(lineNodes)}
              </React.Fragment>
            ))}
          </p>
        );

      case 'unordered_list':
        return (
          <ul
            key={idx}
            className="mb-4 last:mb-0 pl-5 list-disc space-y-1.5 text-[15px] text-slate-700"
          >
            {block.items.map((itemNodes, itemIdx) => (
              <li key={itemIdx} className="leading-relaxed">
                {renderInlineNodes(itemNodes)}
              </li>
            ))}
          </ul>
        );

      case 'ordered_list':
        return (
          <ol
            key={idx}
            className="mb-4 last:mb-0 pl-5 list-decimal space-y-1.5 text-[15px] text-slate-700"
          >
            {block.items.map((itemNodes, itemIdx) => (
              <li key={itemIdx} className="leading-relaxed">
                {renderInlineNodes(itemNodes)}
              </li>
            ))}
          </ol>
        );

      case 'blockquote':
        return (
          <blockquote
            key={idx}
            className="mb-4 last:mb-0 py-3 px-4 border-l-4 border-[#525e3e] bg-[#f8faf5] rounded-r-xl text-slate-700"
          >
            {renderBlockNodes(block.blocks)}
          </blockquote>
        );

      case 'code_block':
        return (
          <pre
            key={idx}
            className="mb-4 last:mb-0 p-3.5 bg-slate-900 text-slate-50 rounded-xl overflow-x-auto font-mono text-[13px] leading-relaxed"
          >
            <code>{block.code}</code>
          </pre>
        );

      case 'hr':
        return <hr key={idx} className="border-0 border-t border-slate-200 my-6" />;

      case 'table':
        return (
          <div
            key={idx}
            className="mb-4 last:mb-0 overflow-x-auto rounded-xl border border-slate-200"
          >
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-[#f2f5ec] border-b-2 border-[#d5dec2]">
                  {block.headers.map((headerNodes, colIdx) => {
                    const align = block.alignments[colIdx] || 'left';
                    const alignClass =
                      align === 'center'
                        ? 'text-center'
                        : align === 'right'
                        ? 'text-right'
                        : 'text-left';
                    return (
                      <th
                        key={colIdx}
                        className={`px-3 py-2.5 font-extrabold text-xs text-slate-900 ${alignClass}`}
                      >
                        {renderInlineNodes(headerNodes)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {block.rows.map((rowCells, rowIdx) => (
                  <tr key={rowIdx}>
                    {rowCells.map((cellNodes, colIdx) => {
                      const align = block.alignments[colIdx] || 'left';
                      const alignClass =
                        align === 'center'
                          ? 'text-center'
                          : align === 'right'
                          ? 'text-right'
                          : 'text-left';
                      return (
                        <td
                          key={colIdx}
                          className={`px-3 py-2.5 text-slate-700 ${alignClass}`}
                        >
                          {renderInlineNodes(cellNodes)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  });
}

export default function MarkdownPreview({
  markdown,
  emptyPlaceholder = 'Nothing to preview yet — enter Markdown text to see how it will look.',
  className = '',
  'data-testid': dataTestId = 'markdown-text-preview',
}: MarkdownPreviewProps) {
  const blocks = useMemo(() => parseMarkdownBlocks(markdown), [markdown]);

  if (blocks.length === 0) {
    return (
      <div
        data-testid={dataTestId}
        className={`rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-xs text-slate-500 italic ${className}`}
      >
        {emptyPlaceholder}
      </div>
    );
  }

  return (
    <div
      data-testid={dataTestId}
      className={`rounded-2xl border border-slate-200 bg-white p-5 break-words ${className}`}
    >
      {renderBlockNodes(blocks)}
    </div>
  );
}
