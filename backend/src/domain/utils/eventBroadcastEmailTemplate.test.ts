import { describe, it, expect } from 'vitest';
import {
  buildEventBroadcastEmailHtml,
  renderMarkdownToEmailHtml,
  sanitizeImageUrl,
  sanitizeLinkUrl,
} from './eventBroadcastEmailTemplate';
import { ClubEvent } from '../entities/ClubEvent';

describe('eventBroadcastEmailTemplate', () => {
  const sampleEvent: ClubEvent = {
    id: 'evt_xmas_2026',
    title: 'PRRC Christmas Party 2026',
    description: 'Annual club party',
    startDate: '2026-12-19T19:30:00.000Z',
    saleStartAt: '2026-11-01T09:00:00.000Z',
    maxTickets: 60,
    ticketPrice: 25,
    address: 'The Brentwood Tap, 48 High St, Brentwood CM14 4AN',
    logoUrl: '',
    fromEmail: 'Peasants Running Club <events@peasants-running-kit.store>',
    createdAt: '2026-10-15T00:00:00.000Z',
    updatedAt: '2026-10-15T00:00:00.000Z',
  };

  it('renders GFM headings, emphasis, lists, blockquotes, code blocks, links, images, dividers, and tables', () => {
    const md = [
      '# Main Heading',
      '## Sub Heading',
      '### Section Three',
      '#### Section Four',
      '',
      'Hello **bold** and *italic* and ***both*** plus ~~old~~ and `inline_code`.',
      'Second line in same paragraph.',
      '',
      '- Arrival at 7:00pm',
      '- Bring your [Digital Ticket](https://peasants-running-kit.store/events_2026)',
      '',
      '1. First course',
      '2. Second course',
      '',
      '> Please let us know about dietary requirements at <events@peasants-running-kit.store>.',
      '',
      '---',
      '',
      '| Group | Pace | Meet Time |',
      '| :--- | :---: | ---: |',
      '| Social | 6:00/km | 09:00 |',
      '',
      '![Route Map](https://peasants-running-kit.store/map.png)',
      '',
      'Bare URL: https://peasants-running-kit.store/route_map_v2.',
      'Angle URL: <https://peasants-running-kit.store/info>',
      '',
      '```',
      'CODE_SAMPLE <tag>',
      '```',
    ].join('\n');

    const html = renderMarkdownToEmailHtml(md);

    expect(html).toContain('<h1 ');
    expect(html).toContain('Main Heading</h1>');
    expect(html).toContain('<h2 ');
    expect(html).toContain('<h3 ');
    expect(html).toContain('<h4 ');
    expect(html).toContain('<strong style="font-weight:700;color:#0f172a;">bold</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('<em>both</em>');
    expect(html).toContain('<del style="color:#64748b;">old</del>');
    expect(html).toContain('<code ');
    expect(html).toContain('inline_code</code>');
    expect(html).toContain('<br />');
    expect(html).toContain('<ul ');
    expect(html).toContain('<ol ');
    expect(html).toContain(
      'href="https://peasants-running-kit.store/events_2026"'
    );
    expect(html).toContain('<blockquote ');
    expect(html).toContain('href="mailto:events@peasants-running-kit.store"');
    expect(html).toContain('<hr ');
    expect(html).toContain('<table ');
    expect(html).toContain('align="center"');
    expect(html).toContain('align="right"');
    expect(html).toContain('src="https://peasants-running-kit.store/map.png"');
    expect(html).toContain(
      'href="https://peasants-running-kit.store/route_map_v2"'
    );
    expect(html).toContain('href="https://peasants-running-kit.store/info"');
    expect(html).toContain('CODE_SAMPLE &lt;tag&gt;');
  });

  it('neutralizes raw HTML tags and unsafe URL protocols against XSS', () => {
    const malicious = [
      '<script>alert("xss")</script>',
      '<img src="x" onerror="alert(1)">',
      '[Click Me](javascript:alert(1))',
      '[Data Link](data:text/html,<script>alert(1)</script>)',
      '![Bad Img](javascript:alert(2))',
    ].join('\n\n');

    const html = renderMarkdownToEmailHtml(malicious);

    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).not.toContain('onerror="alert(1)"');
    expect(html).toContain('&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('data:text/html');
    expect(html).toContain('Click Me');

    expect(sanitizeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeLinkUrl('https://example.com/bad url')).toBeNull();
    expect(sanitizeImageUrl('mailto:test@example.com')).toBeNull();
  });

  it('builds the full PRRC branded HTML email with club header, optional event details box, and logo modes', () => {
    const previewHtml = buildEventBroadcastEmailHtml({
      event: sampleEvent,
      subject: 'Final Event Briefing',
      markdownBody: 'See you on **Saturday**!',
      includeEventDetails: true,
      logoMode: 'browser_preview',
    });

    expect(previewHtml).toContain('Peasants Revolt Running Club');
    expect(previewHtml).toContain('PRRC Christmas Party 2026');
    expect(previewHtml).toContain('src="/logo.png"');
    expect(previewHtml).toContain('The Brentwood Tap, 48 High St, Brentwood CM14 4AN');
    expect(previewHtml).toContain('Saturday');

    const deliveryWithoutDetails = buildEventBroadcastEmailHtml({
      event: sampleEvent,
      subject: 'Thank You For Coming',
      markdownBody: 'Photos are live!',
      includeEventDetails: false,
      logoMode: 'email_delivery',
      hasInlineLogo: true,
    });

    expect(deliveryWithoutDetails).toContain('src="cid:club-logo"');
    expect(deliveryWithoutDetails).not.toContain('The Brentwood Tap');

    const customLogoDelivery = buildEventBroadcastEmailHtml({
      event: {
        ...sampleEvent,
        logoUrl: 'https://storage.googleapis.com/prrc/custom.png',
      },
      subject: 'Custom Logo Test',
      markdownBody: 'Hello runners',
      includeEventDetails: false,
      logoMode: 'email_delivery',
      hasInlineLogo: false,
    });

    expect(customLogoDelivery).toContain(
      'src="https://storage.googleapis.com/prrc/custom.png"'
    );
  });
});
