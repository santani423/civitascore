import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from 'react'

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}

export type FullscreenMode = 'off' | 'native' | 'pseudo'

/**
 * Fullscreen untuk elemen peta. Browser tanpa Fullscreen API pada elemen
 * (mis. Safari iPhone) memakai mode "pseudo": elemen dibuat fixed menutupi layar.
 */
export function useFullscreen(ref: RefObject<HTMLElement | null>) {
  const [mode, setMode] = useState<FullscreenMode>('off')

  useEffect(() => {
    const onChange = () => setMode(document.fullscreenElement === ref.current ? 'native' : (current) => (current === 'native' ? 'off' : current))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [ref])

  useEffect(() => {
    if (mode !== 'pseudo') return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMode('off')
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', onKey)
    }
  }, [mode])

  const toggle = useCallback(async () => {
    const element = ref.current
    if (!element) return
    if (mode === 'native') {
      await document.exitFullscreen().catch(() => undefined)
      return
    }
    if (mode === 'pseudo') {
      setMode('off')
      return
    }
    if (document.fullscreenEnabled && element.requestFullscreen) {
      try {
        await element.requestFullscreen({ navigationUI: 'hide' })
        return
      } catch {
        // Ditolak browser → jatuh ke mode pseudo.
      }
    }
    setMode('pseudo')
  }, [mode, ref])

  return { mode, isFullscreen: mode !== 'off', toggle }
}
