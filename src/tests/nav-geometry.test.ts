import { describe, expect, it } from 'vitest';
import { buildCradleGlowArc, buildNotchedBarPath } from '../components/layout/navGeometry';

describe('sculpted bottom navigation notch geometry', () => {
  it('produces valid finite SVG path commands for center tabs across mobile widths', () => {
    for (const width of [320, 348, 390, 430, 512]) {
      const path = buildNotchedBarPath({
        width,
        height: 66,
        cornerRadius: 18,
        notchCenterX: width / 2,
      });

      expect(path).not.toContain('NaN');
      expect(path).not.toContain('Infinity');
      expect(path.startsWith('M ')).toBe(true);
      expect(path.endsWith(' Z')).toBe(true);
      expect(path).toContain(' C ');
      expect(path).toContain(' A ');
    }
  });

  it('blends gracefully into corners for edge tabs (first and last) on narrow 320px phones', () => {
    const leftEdge = buildNotchedBarPath({
      width: 308,
      height: 66,
      cornerRadius: 18,
      notchCenterX: 29,
    });
    const rightEdge = buildNotchedBarPath({
      width: 308,
      height: 66,
      cornerRadius: 18,
      notchCenterX: 279,
    });

    for (const d of [leftEdge, rightEdge]) {
      expect(d).not.toContain('NaN');
      expect(d).not.toContain('Infinity');
      expect(d.endsWith(' Z')).toBe(true);
      expect(d).toContain(' Q ');
      expect(d).toContain(' A ');
    }
  });

  it('collapses cleanly to a smooth rounded rectangle when notchDepthScale is 0', () => {
    const flat = buildNotchedBarPath({
      width: 360,
      height: 66,
      cornerRadius: 18,
      notchCenterX: 180,
      notchDepthScale: 0,
    });

    expect(flat).not.toContain(' C ');
    expect(flat.startsWith('M 18 0')).toBe(true);
    expect(flat.endsWith(' Z')).toBe(true);
  });

  it('builds a valid finite cradle glow arc clamped safely inside the bar flanks', () => {
    const arcLeft = buildCradleGlowArc({ notchCenterX: 0, width: 348 });
    const arcMid = buildCradleGlowArc({ notchCenterX: 174, width: 348 });
    const arcRight = buildCradleGlowArc({ notchCenterX: 500, width: 348 });

    for (const d of [arcLeft, arcMid, arcRight]) {
      expect(d).not.toContain('NaN');
      expect(d).not.toContain('Infinity');
      expect(d.startsWith('M ')).toBe(true);
      expect(d).toContain(' A ');
    }
  });
});

describe('sculpted Andalusian mihrab horizon and Rub-el-Hizb geometry', () => {
  it('builds finite chamfered ogee-mihrab paths across mobile and tablet widths', async () => {
    const { buildMihrabHorizonPath, buildMihrabCrownFilament, buildEightPointStarPoints } =
      await import('../components/layout/navGeometry');

    for (const width of [308, 360, 420, 720]) {
      for (const apexX of [0, 32, width / 2, width - 32, width]) {
        const body = buildMihrabHorizonPath({ width, bodyHeight: 64, apexX });
        const crown = buildMihrabCrownFilament({ width, apexX });
        for (const d of [body, crown]) {
          expect(d).not.toContain('NaN');
          expect(d).not.toContain('Infinity');
          expect(d.startsWith('M ')).toBe(true);
          expect(d).toContain(' C ');
        }
        expect(body.endsWith(' Z')).toBe(true);
      }
    }

    const star = buildEightPointStarPoints(22, 22, 21.5, 16.5);
    expect(star).not.toContain('NaN');
    expect(star.split(' ').length).toBe(16);
  });
});
