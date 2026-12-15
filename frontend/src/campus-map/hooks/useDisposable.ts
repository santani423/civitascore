import { useEffect, useMemo, type DependencyList } from 'react'

interface Disposable {
  dispose: () => void
}

function isDisposable(value: unknown): value is Disposable {
  return typeof value === 'object' && value !== null && typeof (value as Disposable).dispose === 'function'
}

/** Buang setiap objek ber-`dispose()` di dalam nilai, array, atau record (bersarang). */
function disposeDeep(value: unknown): void {
  if (value === null || value === undefined) return
  if (isDisposable(value)) {
    value.dispose()
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) disposeDeep(item)
    return
  }
  if (typeof value === 'object') {
    for (const item of Object.values(value)) disposeDeep(item)
  }
}

/**
 * useMemo untuk objek GPU (geometry/material/texture) yang otomatis
 * di-dispose saat nilainya diganti atau komponen dilepas. R3F hanya
 * membuang objek yang dideklarasikan sebagai elemen JSX — geometry yang
 * dibuat manual lalu dioper lewat prop tetap harus dibuang sendiri.
 */
export function useDisposable<T>(factory: () => T, deps: DependencyList): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps diteruskan pemanggil, sama seperti useMemo.
  const value = useMemo(factory, deps)

  useEffect(() => () => disposeDeep(value), [value])

  return value
}
