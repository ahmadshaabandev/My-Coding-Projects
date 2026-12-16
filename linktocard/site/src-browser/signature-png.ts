/**
 * The PNG engine of the email signature tool (/tools/email-signature-generator), bundled by
 * scripts/build-browser-bundles.mts into site/public/assets/js/vendor/signature-png.js and loaded by
 * site/public/assets/js/signature-images.js with import() when a PNG picture is first written (build spec 5.4, 7.3).
 * It writes a picture's pixels as a PNG with a limited number of colours, on the visitor's device.
 *
 * Why a bundle: the browser's own canvas PNG is 28% to 44% larger than the source (measured, spec 5.4 step 6) and has no
 * colour reduction, so it is never used as a result. @pdf-lib/upng (MIT, with pako, MIT and Zlib) quantises to a palette
 * and compresses; the same package is already in this repository for the in-browser PDF tools. The bundle has no DOM,
 * no network and no storage: pixels in, bytes out.
 */
import UPNG from '@pdf-lib/upng';

/**
 * `rgba`: width * height * 4 bytes, row by row (what CanvasRenderingContext2D.getImageData gives).
 * `colours`: the largest number of colours in the file, 1 to 256 (a palette, so fewer bytes); 0 = all colours, lossless.
 * Returns the PNG file. Throws a RangeError on arguments that do not describe a picture.
 */
export function encodePng(rgba: ArrayBuffer, width: number, height: number, colours: number): ArrayBuffer {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new RangeError('encodePng: the width and height must be whole numbers from 1');
  if (!(rgba instanceof ArrayBuffer) || rgba.byteLength !== width * height * 4) throw new RangeError('encodePng: the pixels must be width * height * 4 bytes');
  if (!Number.isInteger(colours) || colours < 0 || colours > 256) throw new RangeError('encodePng: colours must be 0 (all) or 1 to 256');
  return UPNG.encode([rgba], width, height, colours);
}
