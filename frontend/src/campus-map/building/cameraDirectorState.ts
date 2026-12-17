import type { DetailMode } from '../store/campusMapStore'

/**
 * Status arahan kamera lantai berdenah, dibagi semua lantai satu gedung (di
 * luar komponen supaya bertahan saat lantai berganti): mode terakhir yang
 * sudah dibingkai — pindah lantai di mode yang sama tidak membingkai ulang —
 * dan permintaan fokus ruang (roomFocusNonce) terakhir yang sudah dijalankan.
 */
export const cameraDirector: { directed: { placeId: string; mode: DetailMode } | null; handledFocus: number } = {
  directed: null,
  handledFocus: 0,
}

/** Lepas status arahan kamera saat seluruh lantai berdenah dilepas dari adegan. */
export function resetCameraDirector() {
  cameraDirector.directed = null
}
