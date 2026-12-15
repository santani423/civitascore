import { CircleGeometry, DoubleSide } from 'three'
import { useDisposable } from '../../hooks/useDisposable'
import { fence, flatPolygon, mergeAll, ribbon } from '../../lib/sceneGeometry'
import type { SceneTheme } from '../../lib/sceneTheme'
import type { PathKind, SiteGeometry } from '../../types'

/**
 * Lapisan tanah, jalan, pagar, dan gerbang. Semua lapisan datar tidak
 * menulis depth dan digambar berurutan lewat renderOrder — tidak ada
 * z-fighting walau beda ketinggiannya hanya sentimeter.
 */

const PATH_LAYERS: Array<{ kind: PathKind; elevation: number; order: number; color: keyof SceneTheme }> = [
  { kind: 'road', elevation: 0.05, order: -9, color: 'road' },
  { kind: 'rail', elevation: 0.05, order: -9, color: 'rail' },
  { kind: 'track', elevation: 0.35, order: -5, color: 'track' },
  { kind: 'service', elevation: 0.4, order: -4, color: 'service' },
  { kind: 'footway', elevation: 0.45, order: -3, color: 'footway' },
]

export interface SiteGroundProps {
  site: SiteGeometry
  theme: SceneTheme
  hide: Array<'ground' | 'paths' | 'vegetation' | 'context-buildings'>
}

export function SiteGround({ site, theme, hide }: SiteGroundProps) {
  const outside = useDisposable(() => {
    const geometry = new CircleGeometry(2200, 72)
    geometry.rotateX(-Math.PI / 2)
    geometry.translate(0, -0.3, 0)
    return geometry
  }, [])
  const campus = useDisposable(() => flatPolygon(site.boundary, 0), [site.boundary])
  const boundaryLine = useDisposable(() => ribbon(site.boundary, 1.4, 0.55, true), [site.boundary])
  const paths = useDisposable(
    () =>
      Object.fromEntries(
        PATH_LAYERS.map(({ kind, elevation }) => [
          kind,
          mergeAll(site.paths.filter((path) => path.kind === kind).map((path) => ribbon(path.points, path.width, elevation))),
        ]),
      ),
    [site.paths],
  )
  const walls = useDisposable(() => mergeAll(site.walls.map((points) => fence(points, 2.2))), [site.walls])

  const showGround = !hide.includes('ground')
  const showPaths = !hide.includes('paths')

  return (
    <group>
      {showGround && (
        <>
          <mesh geometry={outside} renderOrder={-12} receiveShadow>
            <meshStandardMaterial color={theme.outside} roughness={1} depthWrite={false} />
          </mesh>
          <mesh geometry={campus} renderOrder={-11} receiveShadow>
            <meshStandardMaterial color={theme.campus} roughness={1} depthWrite={false} />
          </mesh>
          {boundaryLine && (
            <mesh geometry={boundaryLine} renderOrder={-1}>
              <meshBasicMaterial color={theme.boundary} transparent opacity={0.75} depthWrite={false} />
            </mesh>
          )}
        </>
      )}

      {showPaths &&
        PATH_LAYERS.map(({ kind, order, color }) => {
          const geometry = paths[kind]
          return geometry ? (
            <mesh key={kind} geometry={geometry} renderOrder={order} receiveShadow>
              <meshStandardMaterial color={theme[color] as string} roughness={0.95} depthWrite={false} />
            </mesh>
          ) : null
        })}

      {walls && (
        <mesh geometry={walls} castShadow>
          <meshStandardMaterial color={theme.wall} roughness={0.9} side={DoubleSide} />
        </mesh>
      )}

      {site.gates.map((gate) => (
        <mesh key={gate.id} position={[gate.position[0], 1.2, -gate.position[1]]}>
          <boxGeometry args={[0.8, 2.4, 0.8]} />
          <meshStandardMaterial color={theme.gate} roughness={0.6} />
        </mesh>
      ))}
    </group>
  )
}
