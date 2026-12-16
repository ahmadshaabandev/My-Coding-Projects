// /tools/email-signature-generator: the pipeline of "Shrink a signature you have" (read, clean, measure,
// then the optional steps, each kept only when the look check passes).
//
// STUB written by the scaffold (step 0 of the build): it exports every name of the module's interface, so
// that the site builds and the other modules can import those names before lane 2b has written them.
// Constants are empty values of the right kind; every function throws. Lane 2b overwrites this file.

const NOT_BUILT = 'signature: not built yet';

export const HTML_ENGINE_URL = '';

export function loadEngine() {
  throw new Error(NOT_BUILT);
}

export async function analyse() {
  throw new Error(NOT_BUILT);
}

export async function shrink() {
  throw new Error(NOT_BUILT);
}
