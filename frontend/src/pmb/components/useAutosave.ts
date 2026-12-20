import { useCallback, useEffect, useRef, useState } from 'react'
import { describeError } from '@/pmb/components/useAction'
import type { NormalizedApiError } from '@/services/api'

export interface AutosaveState {
  status: 'idle' | 'saving' | 'saved' | 'error'
  savedAt: Date | null
  message: string | null
}

/**
 * Simpan otomatis setelah pengguna berhenti mengetik (audit temuan 16).
 *
 * `signature` = serialisasi isi form; autosave berjalan bila berbeda dari
 * signature terakhir yang tersimpan. Gagal tidak diulang terus-menerus:
 * percobaan berikutnya menunggu perubahan isi berikutnya. Panggil
 * `markSaved(sig)` setelah simpan manual atau ketika data server diadopsi
 * agar tidak memicu simpan ulang yang sia-sia.
 */
export function useAutosave({ enabled, signature, save, delay = 3000 }: { enabled: boolean; signature: string; save: () => Promise<unknown>; delay?: number }) {
  const [state, setState] = useState<AutosaveState>({ status: 'idle', savedAt: null, message: null })
  const saved = useRef(signature)
  const saveRef = useRef(save)
  saveRef.current = save

  useEffect(() => {
    if (!enabled || signature === saved.current) return undefined

    const timer = window.setTimeout(() => {
      setState((s) => ({ ...s, status: 'saving', message: null }))
      saveRef.current()
        .then(() => {
          saved.current = signature
          setState({ status: 'saved', savedAt: new Date(), message: null })
        })
        .catch((err: NormalizedApiError) => {
          // Tandai signature ini sudah dicoba agar tidak berulang tanpa perubahan baru.
          saved.current = signature
          setState({ status: 'error', savedAt: null, message: err?.status === 409 ? 'Data diubah di tab/perangkat lain. Muat ulang halaman sebelum melanjutkan.' : describeError(err) })
        })
    }, delay)

    return () => window.clearTimeout(timer)
  }, [enabled, signature, delay])

  const markSaved = useCallback((sig: string) => {
    saved.current = sig
  }, [])

  return { ...state, dirty: signature !== saved.current, markSaved }
}

/** Peringatan peramban saat menutup/memuat ulang halaman dengan perubahan belum tersimpan. */
export function useUnsavedChangesGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return undefined

    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handler)

    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
}
