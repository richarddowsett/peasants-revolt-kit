import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import MarkdownPreview from './MarkdownPreview';
import {
  sanitizePreviewImageUrl,
  sanitizePreviewLinkUrl,
} from '@/domain/utils/markdownPreview';

describe('MarkdownPreview & markdownPreview parser', () => {
  it('renders empty placeholder when markdown is blank', () => {
    render(<MarkdownPreview markdown="   " emptyPlaceholder="No Markdown yet" />);
    expect(screen.getByTestId('markdown-text-preview')).toHaveTextContent(
      'No Markdown yet'
    );
  });

  it('renders GFM headings, emphasis, lists, blockquotes, code blocks, links, images, dividers, and tables', () => {
    const md = [
      '# Heading One',
      '## Heading Two',
      '### Heading Three',
      '#### Heading Four',
      '',
      'Hello **bold** __bold2__ *italic* _italic2_ ***both*** ___both2___ ~~strike~~ and `code_span`.',
      'Soft break line.',
      '',
      '- Bullet one',
      '- Visit [Club Store](https://peasants-running-kit.store/events)',
      '',
      '1. Step one',
      '2. Step two',
      '',
      '> Contact <events@peasants-running-kit.store> or <https://peasants-running-kit.store/faq>',
      '',
      '---',
      '',
      '| Pace Group | Target |',
      '| :--- | ---: |',
      '| Social | 6:00/km |',
      '',
      '![Club Logo](https://peasants-running-kit.store/logo.png)',
      '',
      'Check https://peasants-running-kit.store/route_v2.',
      '',
      '```',
      'const x = 1 < 2;',
      '```',
    ].join('\n');

    render(<MarkdownPreview markdown={md} />);
    const container = screen.getByTestId('markdown-text-preview');

    expect(container.querySelector('h1')).toHaveTextContent('Heading One');
    expect(container.querySelector('h2')).toHaveTextContent('Heading Two');
    expect(container.querySelector('h3')).toHaveTextContent('Heading Three');
    expect(container.querySelector('h4')).toHaveTextContent('Heading Four');
    expect(container.querySelector('del')).toHaveTextContent('strike');
    expect(container.querySelector('code')).toHaveTextContent('code_span');
    expect(container.querySelector('ul')).toBeInTheDocument();
    expect(container.querySelector('ol')).toBeInTheDocument();
    expect(container.querySelector('blockquote')).toBeInTheDocument();
    expect(container.querySelector('hr')).toBeInTheDocument();
    expect(container.querySelector('table')).toBeInTheDocument();
    expect(container.querySelector('pre code')).toHaveTextContent('const x = 1 < 2;');

    const storeLink = screen.getByRole('link', { name: 'Club Store' });
    expect(storeLink).toHaveAttribute(
      'href',
      'https://peasants-running-kit.store/events'
    );

    const mailLink = screen.getByRole('link', {
      name: 'events@peasants-running-kit.store',
    });
    expect(mailLink).toHaveAttribute(
      'href',
      'mailto:events@peasants-running-kit.store'
    );

    const bareLink = screen.getByRole('link', {
      name: 'https://peasants-running-kit.store/route_v2',
    });
    expect(bareLink).toHaveAttribute(
      'href',
      'https://peasants-running-kit.store/route_v2'
    );

    const img = screen.getByRole('img', { name: 'Club Logo' });
    expect(img).toHaveAttribute('src', 'https://peasants-running-kit.store/logo.png');
  });

  it('renders raw HTML tags as safe inert text and strips unsafe URL schemes', () => {
    const untrusted = [
      '<script>window.__xss = true;</script>',
      '[Unsafe Link](javascript:alert(1))',
      '![Unsafe Image](javascript:alert(2))',
    ].join('\n\n');

    render(<MarkdownPreview markdown={untrusted} />);
    const container = screen.getByTestId('markdown-text-preview');

    expect(container.querySelector('script')).toBeNull();
    expect(container).toHaveTextContent('<script>window.__xss = true;</script>');
    expect(container.querySelector('a')).toBeNull();
    expect(container).toHaveTextContent('Unsafe Link');
    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('Unsafe Image');

    expect(sanitizePreviewLinkUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizePreviewLinkUrl('https://bad url.com')).toBeNull();
    expect(sanitizePreviewImageUrl('data:image/png;base64,abc')).toBeNull();
  });
});
