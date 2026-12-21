// @vitest-environment node
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { findProductBottom, makeRoomForText } from './endCard';

/** A plain card with one upright block on it, given in fractions of the height. */
const card = (top: number, bottom: number) =>
  sharp({ create: { background: '#1f2a37', channels: 3, height: 360, width: 640 } })
    .composite([
      {
        input: {
          create: {
            background: '#d9a520',
            channels: 3,
            height: Math.round((bottom - top) * 360),
            width: 120,
          },
        },
        left: 260,
        top: Math.round(top * 360),
      },
    ])
    .png()
    .toBuffer();

describe('end card', () => {
  it('finds where the product ends', async () => {
    expect(await findProductBottom(await card(0.2, 0.6))).toBeCloseTo(0.6, 1);
  });

  it('leaves a card with enough room alone', async () => {
    expect(await makeRoomForText(await card(0.2, 0.6))).toBeUndefined();
  });

  it('lifts a product that reaches into the text, at the same size and background', async () => {
    const fitted = (await makeRoomForText(await card(0.15, 0.86)))!;
    expect(await sharp(fitted).metadata()).toMatchObject({ height: 360, width: 640 });
    expect(await findProductBottom(fitted)).toBeLessThanOrEqual(0.7);
    const corner = await sharp(fitted)
      .extract({ height: 1, left: 639, top: 359, width: 1 })
      .removeAlpha()
      .raw()
      .toBuffer();
    expect([...corner]).toEqual([0x1f, 0x2a, 0x37]);
  });
});
