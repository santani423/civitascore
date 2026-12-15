import { useLayoutEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { LabelRegistry } from '../../lib/labelRegistry'
import type { PlaceBounds } from '../../lib/sceneGeometry'

/** Jarak label di atas atap (m). */
const LABEL_LIFT = 6
/** Jarak minimum antarlabel (px) sebelum label berprioritas rendah disembunyikan. */
const LABEL_GAP = 4

interface Placement {
  element: HTMLElement
  x: number
  y: number
  width: number
  height: number
  priority: number
}

/**
 * Memproyeksikan titik label (tengah atap + LABEL_LIFT) ke piksel layar dan
 * menggeser elemen DOM yang terdaftar. Label yang bertumpuk disembunyikan
 * berdasarkan prioritas (terpilih dulu, lalu urutan data). Hanya berjalan
 * saat ada frame baru, yaitu saat kamera/ukuran kanvas berubah.
 */
export function LabelProjector({ registry, bounds }: { registry: LabelRegistry; bounds: Map<string, PlaceBounds> }) {
  const invalidate = useThree((state) => state.invalidate)
  const point = useMemo(() => new Vector3(), [])

  useLayoutEffect(() => {
    registry.invalidate = invalidate
    invalidate()
    return () => {
      registry.invalidate = null
    }
  }, [registry, invalidate])

  // Prioritas 0 → dijalankan setelah CameraControls (prioritas -1) memperbarui kamera.
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld()

    // 1. Baca (ukuran elemen) dan hitung posisi — belum menulis ke DOM.
    const visible: Placement[] = []
    const hidden: HTMLElement[] = []
    let order = 0
    for (const [id, element] of registry.elements) {
      order += 1
      const box = bounds.get(id)
      if (!box) {
        hidden.push(element)
        continue
      }
      point.set(box.ground[0], box.top + LABEL_LIFT, -box.ground[1]).project(camera)
      if (point.z >= 1 || Math.abs(point.x) > 1.1 || Math.abs(point.y) > 1.1) {
        hidden.push(element)
        continue
      }
      visible.push({
        element,
        x: ((point.x + 1) / 2) * size.width,
        y: ((1 - point.y) / 2) * size.height,
        width: element.offsetWidth,
        height: element.offsetHeight,
        priority: element.dataset.selected === 'true' ? -1 : order,
      })
    }

    // 2. Hindari tumpang tindih: label berprioritas tinggi ditempatkan lebih dulu.
    visible.sort((a, b) => a.priority - b.priority)
    const placed: Placement[] = []
    for (const label of visible) {
      const overlaps = placed.some(
        (other) =>
          Math.abs(label.x - other.x) * 2 < label.width + other.width + LABEL_GAP * 2 &&
          Math.abs(label.y - other.y) * 2 < label.height + other.height + LABEL_GAP * 2,
      )
      if (overlaps) hidden.push(label.element)
      else placed.push(label)
    }

    // 3. Tulis.
    for (const element of hidden) element.style.visibility = 'hidden'
    for (const label of placed) {
      label.element.style.visibility = 'visible'
      label.element.style.transform = `translate3d(${label.x.toFixed(1)}px, ${label.y.toFixed(1)}px, 0) translate(-50%, -50%)`
    }
  })

  return null
}
