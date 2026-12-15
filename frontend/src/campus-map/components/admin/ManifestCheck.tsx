import { AlertTriangle, CheckCircle2, FileJson } from 'lucide-react'
import type { CampusDescriptor, CampusMapData, ModelManifest } from '../../types'

/**
 * Pemeriksaan manifest model yang sedang dipakai: lokasi, kecocokan
 * kampus/universitas, entri untuk id yang tidak dikenal, dan kelengkapan
 * metadata (versi, sumber, tingkat verifikasi).
 */
export function ManifestCheck({
  campus,
  data,
  manifest,
  problem,
}: {
  campus: CampusDescriptor
  data: CampusMapData
  manifest: ModelManifest
  problem: string | null
}) {
  const placeIds = new Set(data.places.map((place) => place.id))
  const entries = Object.entries(manifest.places)
  const findings: Array<{ level: 'error' | 'warning'; text: string }> = []

  if (problem) findings.push({ level: 'error', text: problem })
  if (!manifest.universityCode && entries.length > 0) {
    findings.push({ level: 'warning', text: `Manifest belum mencantumkan "universityCode": "${campus.universityCode}" — tambahkan supaya manifest tidak tertukar antar-universitas.` })
  }
  for (const [id, asset] of entries) {
    if (!placeIds.has(id)) findings.push({ level: 'error', text: `Entri "${id}" tidak cocok dengan id lokasi mana pun — model tidak akan tampil.` })
    if (!asset.version) findings.push({ level: 'warning', text: `"${id}": tanpa "version" — cache browser tidak otomatis diperbarui saat berkas diganti.` })
    if (!asset.sources?.length) findings.push({ level: 'warning', text: `"${id}": tanpa "sources" — cantumkan pembuat & referensi model.` })
    if (!asset.confidence) findings.push({ level: 'warning', text: `"${id}": tanpa "confidence" — model dianggap belum terverifikasi.` })
    if (asset.lods?.slice(0, -1).some((lod) => lod.maxDistance === undefined)) {
      findings.push({ level: 'warning', text: `"${id}": hanya level LOD terakhir yang boleh tanpa "maxDistance".` })
    }
  }

  return (
    <section aria-labelledby="cm-admin-manifest" className="rounded-xl border border-border bg-surface p-4 shadow-card">
      <h2 id="cm-admin-manifest" className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
        <FileJson className="size-4 text-ink-tertiary" aria-hidden />
        Manifest model
      </h2>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-ink-tertiary">Berkas</dt>
        <dd className="break-all font-mono text-ink-primary">public/{campus.manifestPath}</dd>
        <dt className="text-ink-tertiary">Kampus</dt>
        <dd className="text-ink-primary">
          {manifest.campusId} {manifest.universityCode ? `· ${manifest.universityCode}` : ''}
        </dd>
        <dt className="text-ink-tertiary">Isi</dt>
        <dd className="text-ink-primary">
          {entries.length} model gedung/area · {manifest.site.length} lapisan site · decoder Meshopt, Draco, KTX2
          {manifest.decoders?.draco || manifest.decoders?.ktx2 ? ' (lokasi decoder ditimpa manifest)' : ' (bawaan aplikasi)'}
        </dd>
      </dl>
      {findings.length === 0 ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="size-4" aria-hidden />
          {entries.length === 0 ? 'Manifest valid dan masih kosong — semua gedung memakai placeholder.' : 'Manifest valid dan metadatanya lengkap.'}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-1.5">
          {findings.map((finding) => (
            <li
              key={finding.text}
              className={finding.level === 'error' ? 'flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300' : 'flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-200'}
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {finding.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
