/**
 * The PNG engine of the email signature tool (/tools/email-signature-generator), bundled by
 * scripts/build-browser-bundles.mts into site/public/assets/js/vendor/signature-png.js and loaded by the
 * page with import() when a PNG picture is first written. It writes a picture's pixels as a PNG with a
 * limited number of colours, on the visitor's device.
 *
 * STUB written by the scaffold (step 0 of the build): it carries the engine's one name, so that the bundle
 * builds and the type check passes before lane 2b has written the engine. The function throws. Lane 2b
 * overwrites this file.
 */
const NOT_BUILT = 'signature: not built yet';

/** `colours`: the largest number of colours in the file; 0 = all. */
export function encodePng(rgba: ArrayBuffer, width: number, height: number, colours: number): ArrayBuffer {
  void rgba;
  void width;
  void height;
  void colours;
  throw new Error(NOT_BUILT);
}
