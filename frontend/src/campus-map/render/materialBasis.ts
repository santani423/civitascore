/**
 * Dasar bukti tampilan material lantai berdenah (tanpa three.js — dipakai
 * panel DOM). Material = lapisan visual; statusnya dicatat terpisah dari geometri.
 */
import type { SurfaceKey } from '../building/archGeometry'
import type { Confidence } from '../types'

export const MATERIAL_BASIS: Partial<Record<SurfaceKey, { label: string; confidence: Confidence; basis: string }>> = {
  floorCream: { label: 'Keramik krem ±60 cm', confidence: 'OBSERVED', basis: 'Tipe dari foto ruang kuliah 2024 (S13); ruang spesifik belum dicek.' },
  floorNeutral: { label: 'Keramik netral', confidence: 'ESTIMATED', basis: 'Lantai koridor/lab/kantor tidak terdokumentasi.' },
  plaster: { label: 'Plester cat putih', confidence: 'OBSERVED', basis: 'Dinding putih pada foto ruang kuliah (S13); ruang lain diasumsikan sama.' },
  brick: { label: 'Aksen terakota', confidence: 'ESTIMATED', basis: 'Dinding koridor beraksen terakota (S15, teks); pola & warna ESTIMATED.' },
  facade: { label: 'Panel terakota fasad', confidence: 'ESTIMATED', basis: 'Bahasa fasad dari foto resmi (S11/S12); penempatan per bidang ESTIMATED.' },
  parapet: { label: 'Tepi pelat putih', confidence: 'ESTIMATED', basis: 'Pelat tepi putih pada foto fasad (S11/S12).' },
  railing: { label: 'Railing hitam', confidence: 'ESTIMATED', basis: 'Railing hitam pada foto fasad (S11/S12); posisi di tepi teritis = hipotesis H2.' },
  glass: { label: 'Kaca gelap', confidence: 'ESTIMATED', basis: 'Kaca gelap pada foto fasad (S11/S12).' },
  ceilingExposed: { label: 'Plafon ekspos + sprinkler merah', confidence: 'OBSERVED', basis: 'Tipe dari foto ruang kuliah 2024 (S13); posisi pipa & lampu ESTIMATED.' },
  ceilingPlain: { label: 'Plafon datar polos', confidence: 'UNKNOWN', basis: 'Plafon ruang selain ruang kuliah tidak terdokumentasi — netral.' },
  chair: {
    label: 'Kursi kuliah ber-tablet',
    confidence: 'OBSERVED',
    basis: 'Tipe dari foto ruang kuliah 2024 (S13). Posisi = simbol kursi pada denah (OBSERVED); simbol yang tertutup ikon Wi-Fi tidak diisi. Arah hadap ESTIMATED (timur: sandaran simbol di barat, bilah hijau di dinding timur).',
  },
  furniture: { label: 'Perabot dari simbol denah', confidence: 'ESTIMATED', basis: 'Posisi & ukuran dari simbol denah (OBSERVED); bentuk & tinggi ilustratif.' },
}


/** Ringkasan satu baris untuk inspektur ruang. */
export const MATERIAL_BASIS_TEXT: Record<'floorCream' | 'floorNeutral' | 'floorStair' | 'floorLift', string> = {
  floorCream: 'Keramik krem ±60 cm — tipe dari foto S13 (OBSERVED)',
  floorNeutral: 'Keramik netral — ESTIMATED (tidak terdokumentasi)',
  floorStair: 'Beton/plester — ESTIMATED',
  floorLift: 'Lantai lift logam gelap — ESTIMATED',
}
