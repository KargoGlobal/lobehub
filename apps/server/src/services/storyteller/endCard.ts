import sharp from 'sharp';

/** The tagline starts at 0.72 of the height and the logo sits under it. */
const PRODUCT_FLOOR = 0.68;
const SAMPLE_WIDTH = 160;
/** Difference from the background, per channel. Soft contact shadows stay below it. */
const THRESHOLD = 48;

/** How far down the picture the product reaches, as a fraction of its height. */
export const findProductBottom = async (picture: Buffer): Promise<number> => {
  const { data, info } = await sharp(picture)
    .removeAlpha()
    .toColourspace('srgb')
    .resize({ width: SAMPLE_WIDTH })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { channels, height, width } = info;
  const edge = Math.round(width * 0.04);

  for (let y = height - 1; y >= 0; y--) {
    const at = (x: number, c: number) => data[(y * width + x) * channels + c];
    // The background can shade from top to bottom, so each row is its own reference.
    const background = Array.from({ length: channels }, (_, c) => {
      let sum = 0;
      for (let x = 0; x < edge; x++) sum += at(x, c) + at(width - 1 - x, c);
      return sum / (edge * 2);
    });
    let hits = 0;
    for (let x = edge; x < width - edge; x++) {
      if (background.some((b, c) => Math.abs(at(x, c) - b) > THRESHOLD)) hits++;
    }
    if (hits >= width * 0.03) return (y + 1) / height;
  }
  return 0;
};

/**
 * Image models don't reliably leave room for text. When the product reaches too
 * low, the picture is scaled down and its plain background drawn out to the
 * edges. Returns nothing when the picture is fine as it is.
 */
export const makeRoomForText = async (picture: Buffer): Promise<Buffer | undefined> => {
  const bottom = await findProductBottom(picture);
  if (bottom <= PRODUCT_FLOOR) return;

  const { height, width } = await sharp(picture).metadata();
  const scale = PRODUCT_FLOOR / bottom;
  const inner = { height: Math.round(height * scale), width: Math.round(width * scale) };
  const left = Math.floor((width - inner.width) / 2);
  return sharp(picture)
    .resize({ ...inner, fit: 'fill' })
    .extend({
      bottom: height - inner.height,
      extendWith: 'copy',
      left,
      right: width - inner.width - left,
      top: 0,
    })
    .png()
    .toBuffer();
};
