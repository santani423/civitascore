/**
 * Preset kualitas render lantai berdenah (tanpa three.js — dipakai juga oleh UI).
 * Preset hanya berlaku saat lantai berdenah tampil; tampilan kampus tetap
 * mengikuti lib/device.ts seperti sebelumnya.
 */
import type { RenderQuality } from '../lib/device'
import type { QualityPreset } from '../store/campusMapStore'

export interface QualitySettings {
  label: string
  /** Peta normal & kekasaran (tanpa = hanya warna). */
  detailMaps: boolean
  anisotropy: number
  /** Ukuran peta bayangan matahari; 0 = tanpa bayangan. */
  shadowMapSize: number
  /** Ambient occlusion layar (N8AO). */
  ao: 'off' | 'half' | 'full'
  /** Bloom tipis, hanya malam. */
  bloom: boolean
  /** MSAA pada render target post-processing (0 = SMAA). */
  multisampling: number
  /** Jumlah lampu nyata (PointLight) malam di sekitar kamera — tetap, supaya shader tidak dikompilasi ulang. */
  pointLights: number
  /** Batas lampu luar ilustratif. */
  outdoorLamps: number
  /** Post-processing aktif sama sekali. */
  effects: boolean
}

export const QUALITY_PRESETS: Record<QualityPreset, QualitySettings> = {
  performance: {
    label: 'Performa',
    detailMaps: false,
    anisotropy: 1,
    shadowMapSize: 0,
    ao: 'off',
    bloom: false,
    multisampling: 0,
    pointLights: 0,
    outdoorLamps: 80,
    effects: false,
  },
  balanced: {
    label: 'Seimbang',
    detailMaps: true,
    anisotropy: 4,
    shadowMapSize: 1024,
    ao: 'off',
    bloom: false,
    multisampling: 0,
    pointLights: 4,
    outdoorLamps: 160,
    effects: true,
  },
  high: {
    label: 'Tinggi',
    detailMaps: true,
    anisotropy: 8,
    shadowMapSize: 2048,
    ao: 'half',
    bloom: true,
    multisampling: 4,
    pointLights: 8,
    outdoorLamps: 260,
    effects: true,
  },
  ultra: {
    label: 'Ultra',
    detailMaps: true,
    anisotropy: 16,
    shadowMapSize: 4096,
    ao: 'full',
    bloom: true,
    multisampling: 8,
    pointLights: 12,
    outdoorLamps: 400,
    effects: true,
  },
}

export const QUALITY_ORDER: QualityPreset[] = ['performance', 'balanced', 'high', 'ultra']

/** Preset bawaan dari tier perangkat: low → Performa, medium → Seimbang, high → Tinggi. Ultra hanya manual. */
export function defaultPreset(quality: RenderQuality): QualityPreset {
  return quality.tier === 'low' ? 'performance' : quality.tier === 'medium' ? 'balanced' : 'high'
}
