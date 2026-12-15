import { useEffect, useMemo } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useCampusMapStore } from '../../store/campusMapStore'

/** Jarak geser (px) maksimum antara pointerdown–up agar dianggap klik, bukan memutar kamera. */
const CLICK_TOLERANCE = 6

/**
 * Handler pointer bersama untuk objek yang bisa di-hover/dipilih.
 * Hover (tooltip) hanya untuk mouse/pen — di layar sentuh, ketuk langsung memilih.
 */
export function usePickHandlers(id: string, selectable: boolean) {
  const domElement = useThree((state) => state.gl.domElement)

  useEffect(
    () => () => {
      if (useCampusMapStore.getState().hoveredId === id) {
        useCampusMapStore.getState().hover(null, null)
        domElement.style.cursor = ''
      }
    },
    [id, domElement],
  )

  return useMemo(
    () => ({
      onPointerOver: (event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation()
        if (event.nativeEvent.pointerType === 'touch') return
        useCampusMapStore.getState().hover(id, { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY })
        domElement.style.cursor = selectable ? 'pointer' : 'help'
      },
      onPointerMove: (event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation()
        if (event.nativeEvent.pointerType === 'touch') return
        if (useCampusMapStore.getState().hoveredId === id) {
          useCampusMapStore.getState().movePointer({ x: event.nativeEvent.clientX, y: event.nativeEvent.clientY })
        }
      },
      onPointerOut: () => {
        if (useCampusMapStore.getState().hoveredId === id) {
          useCampusMapStore.getState().hover(null, null)
          domElement.style.cursor = ''
        }
      },
      onClick: (event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation()
        if (!selectable || event.delta > CLICK_TOLERANCE) return
        useCampusMapStore.getState().select(id)
      },
    }),
    [id, selectable, domElement],
  )
}
