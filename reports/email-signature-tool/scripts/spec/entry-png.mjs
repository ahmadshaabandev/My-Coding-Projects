import UPNG from '@pdf-lib/upng';
export const encodePng = (rgba, w, h, colours) => UPNG.encode([rgba], w, h, colours);
