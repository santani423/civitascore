import { useDisposable } from '../../hooks/useDisposable'
import { flatPolygon, ribbon } from '../../lib/sceneGeometry'
import type { SceneTheme } from '../../lib/sceneTheme'
import type { AreaSurface, CampusPlace } from '../../types'
import type { PlaceVisualState } from './types'
import { usePickHandlers } from './usePickHandlers'

const SURFACE: Record<AreaSurface, { color: keyof SceneTheme; elevation: number; order: number }> = {
  grass: { color: 'grass', elevation: 0.1, order: -10 },
  park: { color: 'park', elevation: 0.2, order: -8 },
  water: { color: 'water', elevation: 0.2, order: -8 },
  parking: { color: 'parking', elevation: 0.2, order: -8 },
  paving: { color: 'paving', elevation: 0.2, order: -8 },
}

export interface AreaPlaceProps {
  place: CampusPlace
  theme: SceneTheme
  state: PlaceVisualState
  receiveShadow: boolean
}

/** Area datar (parkir, danau, taman, ruang terbuka) yang bisa dipilih dari peta atau direktori. */
export function AreaPlace({ place, theme, state, receiveShadow }: AreaPlaceProps) {
  const handlers = usePickHandlers(place.id, place.pickable)
  const surface = SURFACE[place.surface ?? 'paving']
  const fills = useDisposable(() => place.parts.map((part) => flatPolygon(part.footprint, surface.elevation)), [place.parts, surface.elevation])
  const outlines = useDisposable(
    () => place.parts.map((part) => ribbon(part.footprint, place.id === 'open-space' ? 2.4 : 1.6, 0.7, true)),
    [place.parts, place.id],
  )

  const showOutline = state.selected || (state.hovered && place.pickable)
  const baseColor = theme[surface.color] as string

  // Area yang tidak bisa diklik (ruang terbuka seluas kampus) tidak diberi handler,
  // supaya klik di tanah kosong tidak memilihnya secara tidak sengaja.
  const interaction = place.pickable ? handlers : {}

  return (
    <group {...interaction}>
      {fills.map((geometry, index) => (
        <mesh key={index} geometry={geometry} renderOrder={surface.order} receiveShadow={receiveShadow}>
          <meshStandardMaterial
            color={baseColor}
            roughness={place.surface === 'water' ? 0.12 : 1}
            metalness={place.surface === 'water' ? 0.15 : 0}
            emissive={state.selected ? theme.accent : '#000000'}
            emissiveIntensity={state.selected ? 0.18 : 0}
            transparent={state.dimmed}
            opacity={state.dimmed ? 0.35 : 1}
            depthWrite={false}
          />
        </mesh>
      ))}
      {showOutline &&
        outlines.map((geometry, index) =>
          geometry ? (
            <mesh key={`outline-${index}`} geometry={geometry} renderOrder={-1}>
              <meshBasicMaterial color={state.selected ? theme.accent : theme.hover} depthWrite={false} />
            </mesh>
          ) : null,
        )}
    </group>
  )
}
