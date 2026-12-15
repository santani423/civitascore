/**
 * Penghubung label DOM (di luar kanvas) dengan kamera 3D (di dalam kanvas).
 * Lapisan label mendaftarkan elemennya; proyektor di dalam adegan menggeser
 * elemen-elemen itu tiap frame. Tidak memakai drei <Html>, yang membuat satu
 * root React per label dan membongkarnya secara sinkron saat label hilang.
 */
export interface LabelRegistry {
  elements: Map<string, HTMLElement>
  /** Minta satu frame baru (frameloop "demand"); diisi oleh proyektor. */
  invalidate: (() => void) | null
}

export function createLabelRegistry(): LabelRegistry {
  return { elements: new Map(), invalidate: null }
}
