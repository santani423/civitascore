import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'

/**
 * Label lantai rumah boneka tidak boleh bertumpuk. Setelah drei `Html` menaruh label di posisi layarnya
 * (satu frame animasi kemudian), label yang bertabrakan disembunyikan (`visibility`, elemen tetap ada):
 * prioritas lantai terpilih, lalu lantai berdenah, lalu placeholder tanpa denah. Kamera mendekat atau jarak
 * pisah diperbesar → label muncul lagi. Di desktop dengan jarak pisah bawaan tidak ada yang bertabrakan.
 */
export function FloorLabelDeclutter() {
  const gl = useThree((state) => state.gl)
  // drei `Html` menaruh label di `events.connected` (div pembungkus R3F), bukan di induk langsung kanvas.
  const connected = useThree((state) => state.events.connected as HTMLElement | null | undefined)
  const pending = useRef(0)
  const root = () => connected ?? gl.domElement.parentElement

  useEffect(
    () => () => {
      cancelAnimationFrame(pending.current)
      const container = connected ?? gl.domElement.parentElement
      for (const element of container?.querySelectorAll<HTMLElement>('[data-floor-label]') ?? []) element.style.visibility = ''
    },
    [gl, connected],
  )

  useFrame(() => {
    if (pending.current) return
    pending.current = requestAnimationFrame(() => {
      pending.current = 0
      const container = root()
      if (!container) return
      const items = [...container.querySelectorAll<HTMLElement>('[data-floor-label]')].map((element) => ({
        element,
        rect: element.getBoundingClientRect(),
        priority: element.dataset.active === 'true' ? 0 : element.dataset.floorStatus === 'geometry' ? 1 : 2,
      }))
      items.sort((a, b) => a.priority - b.priority)
      const kept: DOMRect[] = []
      for (const { element, rect } of items) {
        const clash = kept.some((other) => rect.top < other.bottom && rect.bottom > other.top && rect.left < other.right && rect.right > other.left)
        const visibility = clash ? 'hidden' : ''
        if (element.style.visibility !== visibility) element.style.visibility = visibility
        if (!clash) kept.push(rect)
      }
    })
  })

  return null
}
