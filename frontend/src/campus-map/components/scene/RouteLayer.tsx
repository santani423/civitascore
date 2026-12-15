import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { BufferGeometry, Float32BufferAttribute, LineDashedMaterial, Line as ThreeLine } from 'three'
import { useDisposable } from '../../hooks/useDisposable'
import type { Router } from '../../lib/routing'
import { ribbon, toScene } from '../../lib/sceneGeometry'
import type { SceneTheme } from '../../lib/sceneTheme'
import { useCampusMapStore } from '../../store/campusMapStore'
import type { LocalPoint } from '../../types'

const ROUTE_ELEVATION = 0.7
const ROUTE_WIDTH = 2.6

/**
 * Rute jalan kaki terpilih: pita biru di atas jalur terpetakan, garis
 * putus-putus untuk sambungan ke gedung (pintu masuk belum diketahui), dan
 * penanda asal/tujuan. Kamera membingkai seluruh rute saat rute berubah.
 */
export function RouteLayer({ router, theme }: { router: Router; theme: SceneTheme }) {
  const request = useCampusMapStore((s) => s.route)
  const invalidate = useThree((s) => s.invalidate)
  const result = useMemo(
    () => (request?.originId ? router.route(request.originId, request.targetId) : null),
    [router, request?.originId, request?.targetId],
  )

  const path = useDisposable(() => (result ? ribbon(result.network, ROUTE_WIDTH, ROUTE_ELEVATION) : null), [result])
  // Hanya geometry/material yang lewat useDisposable (objek Line punya `parent` — jangan ditelusuri).
  const connectorGeometries = useDisposable(
    () =>
      (result?.connectors ?? [])
        .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.5)
        .map(([a, b]) => {
          const geometry = new BufferGeometry()
          geometry.setAttribute('position', new Float32BufferAttribute([...toScene(a, ROUTE_ELEVATION), ...toScene(b, ROUTE_ELEVATION)], 3))
          return geometry
        }),
    [result],
  )
  const dashMaterial = useDisposable(
    () => new LineDashedMaterial({ color: theme.route, dashSize: 2, gapSize: 1.6, depthTest: false, transparent: true }),
    [theme.route],
  )
  const connectorLines = useMemo(
    () =>
      connectorGeometries.map((geometry) => {
        const line = new ThreeLine(geometry, dashMaterial)
        line.computeLineDistances()
        line.renderOrder = 5
        return line
      }),
    [connectorGeometries, dashMaterial],
  )

  useEffect(() => {
    invalidate()
    if (!result) return
    const points: LocalPoint[] = [...result.network, ...result.connectors.flat()]
    useCampusMapStore.getState().cameraApi?.fitPoints(points)
  }, [result, invalidate])

  if (!result) return null
  const start = result.connectors[0][0]
  const end = result.connectors[1][1]
  return (
    <group>
      {path && (
        <mesh geometry={path} renderOrder={4}>
          <meshBasicMaterial color={theme.route} polygonOffset polygonOffsetFactor={-4} depthWrite={false} transparent opacity={0.92} />
        </mesh>
      )}
      {connectorLines.map((line) => (
        <primitive key={line.uuid} object={line} />
      ))}
      <RouteMarker point={start} color={theme.route} label="asal" />
      <RouteMarker point={end} color={theme.accent} label="tujuan" />
    </group>
  )
}

function RouteMarker({ point, color, label }: { point: LocalPoint; color: string; label: string }) {
  const [x, , z] = toScene(point)
  return (
    <group position={[x, 0, z]} name={`route-${label}`}>
      <mesh position={[0, 4, 0]} renderOrder={6}>
        <cylinderGeometry args={[0.35, 0.35, 8, 10]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={[0, 8.6, 0]} renderOrder={6}>
        <sphereGeometry args={[1.8, 16, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, ROUTE_ELEVATION + 0.05, 0]} renderOrder={6}>
        <ringGeometry args={[2.2, 3.4, 24]} />
        <meshBasicMaterial color={color} depthWrite={false} />
      </mesh>
    </group>
  )
}
