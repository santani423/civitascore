import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { BufferGeometry, Float32BufferAttribute, type Group } from 'three'
import { useDisposable } from '../hooks/useDisposable'
import { extrudeFootprint, toScene } from '../lib/sceneGeometry'
import type { LocalPolygon } from '../types'
import { formatLevel, shortFloorLabel } from './labels'
import type { FloorStatusEntry } from './registry'

/**
 * Lantai TANPA denah di mode potongan (dollhouse): hanya pelat tipis
 * transparan dari footprint OpenStreetMap gedung pada elevasi ESTIMATED,
 * bergaris putus-putus, berlabel jelas. Tidak ada dinding/ruang yang digambar
 * dan geometri lantai lain TIDAK disalin. Bisa disembunyikan (toggle panel).
 */
export function FloorPlaceholder({
  entry,
  footprints,
  elevation,
  offsetY,
  labelAt,
  labelCompact,
  reducedMotion,
}: {
  entry: FloorStatusEntry
  footprints: LocalPolygon[]
  elevation: number
  offsetY: number
  /** Posisi label (x, z adegan) — sama dengan label lantai berdenah. */
  labelAt: readonly [number, number]
  /** Kanvas sempit: label satu baris (lihat FloorLabelInfo.compact). */
  labelCompact: boolean
  reducedMotion: boolean
}) {
  const ref = useRef<Group>(null)
  const invalidate = useThree((state) => state.invalidate)
  const slabs = useDisposable(() => footprints.map((footprint) => extrudeFootprint(footprint, 0.08, -0.08)), [footprints])
  const outline = useDisposable(() => {
    const positions: number[] = []
    for (const footprint of footprints) {
      for (let index = 0; index < footprint.length; index += 1) {
        positions.push(...toScene(footprint[index], 0.02), ...toScene(footprint[(index + 1) % footprint.length], 0.02))
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    return geometry
  }, [footprints])
  // Posisi awal tetap — tinggi selanjutnya dianimasikan seperti lantai berdenah.
  const position = useMemo(() => [0, elevation + offsetY, 0] as [number, number, number], [elevation]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => invalidate(), [offsetY, invalidate])

  useFrame((_, delta) => {
    const group = ref.current
    if (!group) return
    const target = elevation + offsetY
    const diff = target - group.position.y
    if (diff === 0) return
    if (reducedMotion || Math.abs(diff) < 0.002) group.position.y = target
    else group.position.y += diff * (1 - Math.exp(-Math.min(delta, 0.1) * 7))
    invalidate()
  })

  const level = entry.levelM ? formatLevel(entry.levelM.value) : '?'
  return (
    <group ref={ref} position={position} name={`floor-placeholder:${entry.floorId}`}>
      {slabs.map((geometry, index) => (
        <mesh key={index} geometry={geometry} raycast={() => null} renderOrder={2}>
          <meshBasicMaterial color="#94a3b8" transparent opacity={0.14} depthWrite={false} />
        </mesh>
      ))}
      <lineSegments geometry={outline} raycast={() => null} onUpdate={(line) => line.computeLineDistances()}>
        <lineDashedMaterial color="#64748b" dashSize={1.6} gapSize={1.1} transparent opacity={0.9} />
      </lineSegments>
      <Html position={[labelAt[0], 0.3, labelAt[1]]} zIndexRange={[12, 0]} style={{ pointerEvents: 'none', transform: 'translate(0, -50%)' }}>
        <div
          data-floor-label={entry.floorId}
          data-floor-status={entry.status}
          className={`whitespace-nowrap rounded-md border border-dashed border-slate-400 bg-surface/85 text-ink-secondary shadow-card ${labelCompact ? 'px-1 py-px text-[10px] leading-none' : 'px-1.5 py-px text-[11px] leading-[1.15]'}`}
        >
          {labelCompact ? (
            <>
              {/* Ringkas: "≈" = elevasi ESTIMASI; garis putus-putus = tanpa denah (legenda di panel pengaturan). */}
              <span aria-hidden>
                <span className="font-semibold text-ink-primary">{shortFloorLabel(entry.label)}</span> ≈{level}
              </span>
              <span className="sr-only">
                {entry.label} {level} ESTIMASI · tanpa denah
              </span>
            </>
          ) : (
            <>
              <span className="block">
                <span className="font-semibold text-ink-primary">{entry.label}</span> {level}
              </span>{' '}
              <span className="block">ESTIMASI · tanpa denah</span>
            </>
          )}
        </div>
      </Html>
    </group>
  )
}
