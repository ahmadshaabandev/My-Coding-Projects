// /tools/email-signature-generator: every sentence the page script writes that is not an install step,
// by its wording id.
//
// STUB written by the scaffold (step 0 of the build): it exports every name of the module's interface, so
// that the site builds and the other modules can import those names before lane 3 has written them.
// Constants are empty values of the right kind; every function throws. Lane 3 overwrites this file.

const NOT_BUILT = 'signature: not built yet';

export const MESSAGES = {};

export function message() {
  throw new Error(NOT_BUILT);
}
