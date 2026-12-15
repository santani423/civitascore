import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useState, type ChangeEvent } from 'react'
import { Check, ClipboardCopy, FileUp, TriangleAlert } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { boundsCenter, boundsOf } from '../../lib/geometry'
import { formatBytes, inspectGlb, type GlbReport } from '../../lib/glbInspect'
import { CONFIDENCE_META } from '../../lib/labels'
import type { CampusMapData, Confidence, LocalPolygon, ModelManifest, Vec3 } from '../../types'
import type { MeasuredBounds, PreviewTransform } from './GlbPreview'

// three.js + R3F hanya diunduh setelah berkas GLB dipilih.
const GlbPreview = lazy(() => import('./GlbPreview'))

const round = (value: number, digits = 2) => Number(value.toFixed(digits))
const roundVec = (vector: Vec3): Vec3 => [round(vector[0]), round(vector[1]), round(vector[2])]
const CONFIDENCES: Confidence[] = ['VERIFIED', 'OBSERVED', 'ESTIMATED', 'UNKNOWN']

function NumberField({ label, value, onChange, step = 0.1 }: { label: string; value: number; onChange: (value: number) => void; step?: number }) {
  const id = useId()
  return (
    <label htmlFor={id} className="flex flex-col gap-0.5 text-[11px] text-ink-secondary">
      {label}
      <input
        id={id}
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(Number.parseFloat(event.target.value) || 0)}
        className="h-8 w-full rounded-md border border-border-strong bg-surface px-2 text-sm text-ink-primary focus:border-cm-accent focus:outline-none"
      />
    </label>
  )
}

function VecFields({ label, value, onChange, step }: { label: string; value: Vec3; onChange: (value: Vec3) => void; step?: number }) {
  const axes = ['x (timur)', 'y (utara)', 'z (atas)']
  return (
    <fieldset>
      <legend className="text-xs font-medium text-ink-primary">{label}</legend>
      <div className="mt-1 grid grid-cols-3 gap-1.5">
        {axes.map((axis, index) => (
          <NumberField
            key={axis}
            label={axis}
            step={step}
            value={value[index]}
            onChange={(next) => onChange(value.map((current, i) => (i === index ? next : current)) as unknown as Vec3)}
          />
        ))}
      </div>
    </fieldset>
  )
}

/**
 * Meja kerja GLB: periksa berkas (ukuran, kompresi, segitiga), pratinjau di
 * atas footprint gedung target, atur transformasi, lalu salin entri manifest
 * yang siap ditempel ke manifest.json. Tidak ada yang diunggah atau disimpan
 * dari sini — penyimpanan butuh endpoint backend (lihat rancangan).
 */
export function GlbWorkbench({ data, manifest }: { data: CampusMapData; manifest: ModelManifest }) {
  const fileId = useId()
  const targetId = useId()
  const buildings = useMemo(() => data.places.filter((place) => place.parts.length > 0 && place.kind === 'building'), [data.places])
  const [target, setTarget] = useState(buildings[0]?.id ?? '')
  const [file, setFile] = useState<{ name: string; url: string; report: GlbReport } | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [transform, setTransform] = useState<PreviewTransform>({ offset: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] })
  const [measured, setMeasured] = useState<MeasuredBounds | null>(null)
  const [confidence, setConfidence] = useState<Confidence>('ESTIMATED')
  const [version, setVersion] = useState(() => new Date().toISOString().slice(0, 10))
  const [copied, setCopied] = useState(false)

  const place = buildings.find((item) => item.id === target) ?? null
  const center = useMemo(() => (place ? boundsCenter(boundsOf(place.parts.flatMap((part) => part.footprint))) : ([0, 0] as const)), [place])
  const footprints = useMemo<LocalPolygon[]>(
    () => (place ? place.parts.map((part) => part.footprint.map(([x, y]) => [x - center[0], y - center[1]] as const)) : []),
    [place, center],
  )

  useEffect(() => () => (file ? URL.revokeObjectURL(file.url) : undefined), [file])

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0]
    event.target.value = ''
    if (!picked) return
    setFileError(null)
    setPreviewError(null)
    setMeasured(null)
    try {
      const report = inspectGlb(await picked.arrayBuffer())
      setFile({ name: picked.name, url: URL.createObjectURL(picked), report })
    } catch (error) {
      setFile(null)
      setFileError(error instanceof Error ? error.message : String(error))
    }
  }

  const onMeasured = useCallback((bounds: MeasuredBounds) => setMeasured(bounds), [])
  const onPreviewError = useCallback((message: string) => setPreviewError(message), [])

  const entry = useMemo(() => {
    if (!file || !place) return null
    const position = roundVec([center[0] + transform.offset[0], center[1] + transform.offset[1], transform.offset[2]])
    const uniform = transform.scale.every((value) => value === transform.scale[0])
    const value: Record<string, unknown> = {
      url: `./${place.id}/${file.name}`,
      name: place.name,
      version,
      position,
      rotation: roundVec(transform.rotation),
      scale: uniform ? transform.scale[0] : roundVec(transform.scale),
    }
    if (measured) {
      value.bounds = {
        min: roundVec([center[0] + measured.min[0], center[1] + measured.min[1], measured.min[2]]),
        max: roundVec([center[0] + measured.max[0], center[1] + measured.max[1], measured.max[2]]),
      }
    }
    value.confidence = confidence
    // Sumber TIDAK diisi otomatis: wajib diisi pembuat model (pembuat, referensi foto/denah, lisensi).
    value.sources = []
    value.note = 'Isi "sources" sebelum dipublikasikan.'
    return JSON.stringify({ [place.id]: value }, null, 2)
  }, [file, place, center, transform, measured, confidence, version])

  const copy = async () => {
    if (!entry) return
    try {
      await navigator.clipboard.writeText(entry)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const footprintSize = useMemo(() => {
    if (!place) return null
    const box = boundsOf(place.parts.flatMap((part) => part.footprint))
    return [box.maxX - box.minX, box.maxY - box.minY] as const
  }, [place])

  return (
    <section aria-labelledby="cm-admin-glb" className="rounded-xl border border-border bg-surface p-4 shadow-card">
      <h2 id="cm-admin-glb" className="text-sm font-semibold text-ink-primary">
        Periksa &amp; pratinjau model GLB
      </h2>
      <p className="mt-0.5 text-xs text-ink-secondary">
        Berkas dibaca di browser ini saja (tidak diunggah). Hasilnya: laporan berkas dan entri manifest untuk ditempel ke{' '}
        <code className="font-mono">manifest.json</code> bersama berkas GLB-nya.
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label htmlFor={targetId} className="flex flex-col gap-1 text-xs font-medium text-ink-primary">
          Gedung target
          <select
            id={targetId}
            value={target}
            onChange={(event) => {
              setTarget(event.target.value)
              setMeasured(null)
            }}
            className="h-9 rounded-lg border border-border-strong bg-surface px-2 text-sm font-normal text-ink-primary focus:border-cm-accent focus:outline-none"
          >
            {buildings.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1 text-xs font-medium text-ink-primary">
          Berkas GLB
          <label
            htmlFor={fileId}
            className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 text-sm font-normal text-ink-secondary hover:border-cm-accent hover:text-ink-primary"
          >
            <FileUp className="size-4" aria-hidden />
            <span className="truncate">{file ? file.name : 'Pilih berkas .glb…'}</span>
          </label>
          <input id={fileId} type="file" accept=".glb,model/gltf-binary" className="sr-only" aria-label="Pilih berkas GLB" onChange={(event) => void onFile(event)} />
        </div>
      </div>

      {fileError && (
        <Alert variant="danger" className="mt-3" title="Berkas tidak dapat dibaca">
          {fileError}
        </Alert>
      )}

      {file && (
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <div aria-label="Laporan berkas GLB" role="region" className="rounded-lg border border-border p-3 text-xs">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                <dt className="text-ink-tertiary">Ukuran</dt>
                <dd className="text-ink-primary">
                  {formatBytes(file.report.byteLength)} (gambar tertanam {formatBytes(file.report.imageBytes)})
                </dd>
                <dt className="text-ink-tertiary">Isi</dt>
                <dd className="text-ink-primary">
                  {file.report.meshes} mesh · {file.report.primitives} primitive · {file.report.materials} material · {file.report.textures} tekstur ·{' '}
                  {file.report.triangles.toLocaleString('id-ID')} segitiga
                </dd>
                <dt className="text-ink-tertiary">Kompresi</dt>
                <dd className="text-ink-primary">
                  {[file.report.compression.draco && 'Draco', file.report.compression.meshopt && 'Meshopt', file.report.compression.ktx2 && 'KTX2', file.report.compression.quantized && 'kuantisasi']
                    .filter(Boolean)
                    .join(', ') || 'tidak ada'}
                </dd>
                <dt className="text-ink-tertiary">Pembuat</dt>
                <dd className="text-ink-primary">{[file.report.generator, file.report.copyright].filter(Boolean).join(' · ') || '—'}</dd>
                {measured && (
                  <>
                    <dt className="text-ink-tertiary">Dimensi model</dt>
                    <dd className="text-ink-primary">
                      {measured.size.map((value) => value.toLocaleString('id-ID', { maximumFractionDigits: 1 })).join(' × ')} m (timur × utara × tinggi)
                    </dd>
                  </>
                )}
                {footprintSize && (
                  <>
                    <dt className="text-ink-tertiary">Footprint OSM</dt>
                    <dd className="text-ink-primary">
                      ±{footprintSize.map((value) => value.toLocaleString('id-ID', { maximumFractionDigits: 1 })).join(' × ')} m (kotak pembatas)
                    </dd>
                  </>
                )}
              </dl>
              {file.report.warnings.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1 text-amber-800 dark:text-amber-200">
                  {file.report.warnings.map((warning) => (
                    <li key={warning} className="flex items-start gap-1.5">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      {warning}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <VecFields label="Geser dari tengah footprint (m)" value={transform.offset} onChange={(offset) => setTransform((current) => ({ ...current, offset }))} />
            <VecFields label="Rotasi (derajat)" step={1} value={transform.rotation} onChange={(rotation) => setTransform((current) => ({ ...current, rotation }))} />
            <VecFields label="Skala" step={0.01} value={transform.scale} onChange={(scale) => setTransform((current) => ({ ...current, scale }))} />

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-[11px] text-ink-secondary">
                Tingkat verifikasi
                <select
                  value={confidence}
                  onChange={(event) => setConfidence(event.target.value as Confidence)}
                  className="h-8 rounded-md border border-border-strong bg-surface px-2 text-sm text-ink-primary"
                >
                  {CONFIDENCES.map((level) => (
                    <option key={level} value={level}>
                      {level} — {CONFIDENCE_META[level].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-[11px] text-ink-secondary">
                Versi
                <input
                  value={version}
                  onChange={(event) => setVersion(event.target.value)}
                  className="h-8 rounded-md border border-border-strong bg-surface px-2 text-sm text-ink-primary"
                />
              </label>
            </div>
            {confidence === 'VERIFIED' && (
              <p className="text-[11px] text-amber-800 dark:text-amber-200">
                VERIFIED hanya untuk model yang dibuat dari gambar kerja/survei resmi — sertakan sumbernya di "sources".
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <div className="relative h-[320px] overflow-hidden rounded-lg border border-border bg-surface-hover" aria-label="Pratinjau model GLB">
              <Suspense fallback={<p className="p-3 text-xs text-ink-secondary">Memuat pratinjau…</p>}>
                <GlbPreview
                  url={file.url}
                  decoders={manifest.decoders}
                  footprints={footprints}
                  transform={transform}
                  onMeasured={onMeasured}
                  onError={onPreviewError}
                />
              </Suspense>
              <p className="pointer-events-none absolute bottom-2 left-2 cm-glass rounded px-2 py-0.5 text-[11px] text-ink-secondary">
                Garis oranye = footprint OSM {place?.name}
              </p>
            </div>
            {previewError && (
              <Alert variant="danger" title="Pratinjau gagal">
                {previewError}
              </Alert>
            )}
            {entry && (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-ink-primary">Entri manifest (places)</p>
                  <button
                    type="button"
                    onClick={() => void copy()}
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
                  >
                    {copied ? <Check className="size-3.5" aria-hidden /> : <ClipboardCopy className="size-3.5" aria-hidden />}
                    {copied ? 'Tersalin' : 'Salin'}
                  </button>
                </div>
                <pre aria-label="Entri manifest" className="cm-scroll mt-1 max-h-64 overflow-auto rounded-lg bg-ink-primary p-3 font-mono text-[11px] leading-relaxed text-background">
                  {entry}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
