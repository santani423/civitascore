import { DefaultLoadingManager } from 'three'

export interface LoadingSnapshot {
  active: boolean
  progress: number
  item: string | null
  loaded: number
  total: number
}

/**
 * Pantau unduhan aset three.js (GLB, tekstur) lewat DefaultLoadingManager.
 *
 * Pengganti `useProgress` drei: callback loader bisa terpanggil di tengah
 * render React (useLoader menangguhkan komponen sambil memulai unduhan), jadi
 * pembaruan ditunda ke task berikutnya dan digabung. Mengembalikan fungsi
 * pembersih yang memulihkan handler sebelumnya.
 */
export function trackLoadingProgress(onChange: (snapshot: LoadingSnapshot) => void): () => void {
  const manager = DefaultLoadingManager
  const previous = { onStart: manager.onStart, onProgress: manager.onProgress, onLoad: manager.onLoad, onError: manager.onError }
  let snapshot: LoadingSnapshot = { active: false, progress: 0, item: null, loaded: 0, total: 0 }
  let timer: ReturnType<typeof setTimeout> | null = null

  const schedule = (next: LoadingSnapshot) => {
    snapshot = next
    timer ??= setTimeout(() => {
      timer = null
      onChange(snapshot)
    }, 0)
  }
  const percent = (loaded: number, total: number) => (total > 0 ? (loaded / total) * 100 : 0)

  manager.onStart = (item, loaded, total) => schedule({ active: true, progress: percent(loaded, total), item, loaded, total })
  manager.onProgress = (item, loaded, total) => schedule({ active: loaded < total, progress: percent(loaded, total), item, loaded, total })
  manager.onLoad = () => schedule({ ...snapshot, active: false, progress: 100 })
  manager.onError = (item) => schedule({ ...snapshot, item })

  return () => {
    if (timer) clearTimeout(timer)
    Object.assign(manager, previous)
  }
}
