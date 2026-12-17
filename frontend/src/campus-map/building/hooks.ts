import type { RenderQuality } from '../lib/device'
import { defaultPreset, QUALITY_PRESETS, type QualitySettings } from '../render/qualityPresets'
import { useCampusMapStore } from '../store/campusMapStore'
import { findDetailedFloor, type DetailedFloorSpec } from './registry'

/** Lantai terpilih yang punya rekonstruksi denah (null = tampilan kampus biasa). */
export function useSelectedDetail(): DetailedFloorSpec | null {
  const selectedId = useCampusMapStore((s) => s.selectedId)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  return findDetailedFloor(selectedId, selectedFloorId)
}

/** Preset kualitas aktif (pilihan pengguna, atau bawaan dari tier perangkat). */
export function useQualitySettings(quality: RenderQuality): QualitySettings {
  const preset = useCampusMapStore((s) => s.qualityPreset) ?? defaultPreset(quality)
  return QUALITY_PRESETS[preset]
}
