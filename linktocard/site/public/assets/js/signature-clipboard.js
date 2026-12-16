// /tools/email-signature-generator: copying the signature (as it looks, as HTML, as plain text) and
// downloading it as a file.
//
// STUB written by the scaffold (step 0 of the build): it exports every name of the module's interface, so
// that the site builds and the other modules can import those names before lane 3 has written them.
// Constants are empty values of the right kind; every function throws. Lane 3 overwrites this file.

const NOT_BUILT = 'signature: not built yet';

export async function copyRich() {
  throw new Error(NOT_BUILT);
}

export async function copyPlain() {
  throw new Error(NOT_BUILT);
}

export function download() {
  throw new Error(NOT_BUILT);
}
