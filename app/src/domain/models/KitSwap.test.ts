import { describe, it, expect } from 'vitest';
import {
  formatGenderFitLabel,
  formatMatchForWhatsApp,
  SwapMatch,
} from './KitSwap';

describe('KitSwap domain helpers', () => {
  it('formats gender fit labels cleanly', () => {
    expect(formatGenderFitLabel('men')).toBe("Men's Fit");
    expect(formatGenderFitLabel('women')).toBe("Women's Fit");
    expect(formatGenderFitLabel('unisex')).toBe('Unisex Fit');
  });

  it('formats a 3-way swap match into a clear WhatsApp handoff message with notes', () => {
    const match: SwapMatch = {
      id: 'MATCH-123',
      productId: 'jacket-1',
      productName: 'PRRC Club Running Jacket',
      genderFit: 'men',
      cycleLength: 3,
      swapIds: ['swp-joe', 'swp-sam', 'swp-pete'],
      transfers: [
        {
          fromSwapId: 'swp-joe',
          fromMemberName: 'Joe',
          toSwapId: 'swp-sam',
          toMemberName: 'Sam',
          size: "Men's XL",
        },
        {
          fromSwapId: 'swp-sam',
          fromMemberName: 'Sam',
          toSwapId: 'swp-pete',
          toMemberName: 'Pete',
          size: "Men's M",
        },
        {
          fromSwapId: 'swp-pete',
          fromMemberName: 'Pete',
          toSwapId: 'swp-joe',
          toMemberName: 'Joe',
          size: "Men's L",
        },
      ],
      participantNotes: [
        { swapId: 'swp-joe', memberName: 'Joe', notes: 'Unworn with tags' },
      ],
      status: 'confirmed',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    const text = formatMatchForWhatsApp(match);
    expect(text).toContain("PRRC Kit Swap Match (3-Way) — PRRC Club Running Jacket (Men's Fit)");
    expect(text).toContain("1. Joe gives Men's XL → Sam");
    expect(text).toContain("2. Sam gives Men's M → Pete");
    expect(text).toContain("3. Pete gives Men's L → Joe");
    expect(text).toContain('Notes:');
    expect(text).toContain('- Joe: Unworn with tags');
  });

  it('omits Notes section when no participant notes exist', () => {
    const match: SwapMatch = {
      id: 'MATCH-2',
      productId: 'jacket-1',
      productName: 'PRRC Club Running Jacket',
      genderFit: 'unisex',
      cycleLength: 2,
      swapIds: ['a', 'b'],
      transfers: [
        { fromSwapId: 'a', fromMemberName: 'Joe', toSwapId: 'b', toMemberName: 'Pete', size: 'XL' },
        { fromSwapId: 'b', fromMemberName: 'Pete', toSwapId: 'a', toMemberName: 'Joe', size: 'L' },
      ],
      status: 'confirmed',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    const text = formatMatchForWhatsApp(match);
    expect(text).not.toContain('Notes:');
    expect(text).toContain('1. Joe gives XL → Pete');
    expect(text).toContain('2. Pete gives L → Joe');
  });
});
