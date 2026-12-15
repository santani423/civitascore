import { useState } from 'react'
import { CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { formatBytes } from '../../lib/glbInspect'
import type { CampusMapData, ModelManifest } from '../../types'
import { ConfidenceBadge } from '../Provenance'

interface FileCheck {
  ok: boolean
  status: number | null
  bytes: number | null
}

/** Semua URL berkas model sebuah entri manifest (dasar, detail, LOD). */
function assetUrls(asset: ModelManifest['places'][string]): string[] {
  return [asset.url, asset.detailUrl, ...(asset.lods?.map((lod) => lod.url) ?? [])].filter((url, index, list): url is string => !!url && list.indexOf(url) === index)
}

async function checkUrl(url: string): Promise<FileCheck> {
  try {
    const response = await fetch(url, { method: 'HEAD', cache: 'no-cache' })
    const length = Number.parseInt(response.headers.get('content-length') ?? '', 10)
    return { ok: response.ok, status: response.status, bytes: Number.isFinite(length) ? length : null }
  } catch {
    return { ok: false, status: null, bytes: null }
  }
}

/**
 * Status model 3D setiap lokasi: placeholder atau GLB, tingkat verifikasi,
 * lantai & ruangan yang tercatat, dan (sesuai permintaan) ketersediaan
 * berkas GLB di server.
 */
export function ModelStatusTable({ data, manifest }: { data: CampusMapData; manifest: ModelManifest }) {
  const [checks, setChecks] = useState<Record<string, FileCheck> | null>(null)
  const [checking, setChecking] = useState(false)
  const urls = Object.values(manifest.places).flatMap(assetUrls)

  const runChecks = async () => {
    setChecking(true)
    const results = await Promise.all(urls.map(async (url) => [url, await checkUrl(url)] as const))
    setChecks(Object.fromEntries(results))
    setChecking(false)
  }

  const totalBytes = checks ? Object.values(checks).reduce((sum, check) => sum + (check.bytes ?? 0), 0) : 0

  return (
    <section aria-labelledby="cm-admin-status" className="rounded-xl border border-border bg-surface shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 id="cm-admin-status" className="text-sm font-semibold text-ink-primary">
            Status model per lokasi
          </h2>
          <p className="text-xs text-ink-secondary">
            {data.places.filter((place) => manifest.places[place.id]).length} dari {data.places.length} lokasi punya entri GLB di manifest.
            {checks && ` Total berkas terperiksa: ${formatBytes(totalBytes)}.`}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={urls.length === 0 || checking}
          leftIcon={checking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          onClick={() => void runChecks()}
        >
          Periksa berkas model
        </Button>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-surface-hover text-xs text-ink-secondary">
            <tr>
              <th className="px-4 py-2 font-medium">Lokasi</th>
              <th className="px-4 py-2 font-medium">Model 3D</th>
              <th className="px-4 py-2 font-medium">Verifikasi</th>
              <th className="px-4 py-2 font-medium">Lantai · ruangan</th>
              <th className="px-4 py-2 font-medium">Berkas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.places.map((place) => {
              const asset = manifest.places[place.id]
              const rooms = place.levels.reduce((sum, level) => sum + level.rooms.length, 0)
              const floorConflict = (place.floorCount.alternatives?.length ?? 0) > 0
              return (
                <tr key={place.id} className="align-top">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-ink-primary">{place.name}</p>
                    <p className="font-mono text-[11px] text-ink-tertiary">{place.id}</p>
                  </td>
                  <td className="px-4 py-2.5">
                    {asset ? (
                      <Badge variant="success">GLB{asset.lods ? ` + ${asset.lods.length} LOD` : ''}{asset.detailUrl ? ' + detail' : ''}</Badge>
                    ) : place.massing ? (
                      <Badge variant="warning">Placeholder</Badge>
                    ) : (
                      <Badge variant="neutral">{place.kind === 'area' ? 'Area datar' : '—'}</Badge>
                    )}
                    {asset?.version && <p className="mt-1 text-[11px] text-ink-tertiary">versi {asset.version}</p>}
                  </td>
                  <td className="px-4 py-2.5">
                    {asset?.confidence ? (
                      <ConfidenceBadge confidence={asset.confidence} />
                    ) : asset ? (
                      <span className="text-xs text-ink-tertiary">tidak dicantumkan</span>
                    ) : place.massing ? (
                      <ConfidenceBadge confidence={place.massing.confidence} />
                    ) : (
                      <span className="text-xs text-ink-tertiary">—</span>
                    )}
                    {asset && !asset.sources?.length && <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">sumber model belum dicantumkan</p>}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-ink-secondary">
                    {place.kind === 'building' ? (
                      <>
                        {place.levels.length} lantai tercatat · {rooms} ruangan
                        {floorConflict && <span className="block text-amber-700 dark:text-amber-300">jumlah lantai antar-sumber berbeda</span>}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    {!asset ? (
                      <span className="text-ink-tertiary">—</span>
                    ) : !checks ? (
                      <span className="text-ink-tertiary">belum diperiksa</span>
                    ) : (
                      <ul className="flex flex-col gap-0.5">
                        {assetUrls(asset).map((url) => {
                          const check = checks[url]
                          return (
                            <li key={url} className="flex items-center gap-1.5" title={url}>
                              {check?.ok ? <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden /> : <XCircle className="size-3.5 text-red-600" aria-hidden />}
                              <span className="max-w-[180px] truncate font-mono text-[11px]">{url.split('/').pop()?.split('?')[0]}</span>
                              <span className="text-ink-tertiary">
                                {check?.ok ? (check.bytes !== null ? formatBytes(check.bytes) : 'OK') : `gagal${check?.status ? ` (${check.status})` : ''}`}
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
