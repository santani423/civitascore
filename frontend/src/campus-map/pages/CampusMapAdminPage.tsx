import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { ROUTES } from '@/constants/routes'
import { GlbWorkbench } from '../components/admin/GlbWorkbench'
import { ManifestCheck } from '../components/admin/ManifestCheck'
import { ModelStatusTable } from '../components/admin/ModelStatusTable'
import { CampusMapStateView } from '../components/CampusMapStateView'
import { useCampusMapData } from '../hooks/useCampusMapData'
import { MAP_URL_PARAMS } from '../lib/urlParams'
import { CAMPUS_MAP_SOURCE } from '../services/campusMapService'
import '../styles/campus-map.css'

/**
 * Alat kelola 3D Campus Map (permission CAMPUS_MAP_ADMIN_PERMISSION, dijaga
 * di routePermissions). Tahap ini hanya membaca: status model, validasi
 * manifest, pemeriksa & pratinjau GLB, dan pembuat entri manifest. Simpan,
 * unggah, dan riwayat versi menunggu endpoint backend — rancangannya di
 * docs/campus-map/RANCANGAN-BACKEND.md.
 */
export function CampusMapAdminPage() {
  const [searchParams] = useSearchParams()
  const { state, refetch } = useCampusMapData(searchParams.get(MAP_URL_PARAMS.campus))

  return (
    <div className="cm-root flex flex-col gap-4">
      <PageHeader
        title="Kelola 3D Campus Map"
        description={
          state.status === 'ready'
            ? `${state.bundle.campus.name} — ${state.university.name}`
            : state.status === 'no-campus' || state.status === 'error'
              ? state.university.name
              : 'Status model, manifest, dan pemeriksa GLB'
        }
        breadcrumb={[{ label: 'Dashboard', path: ROUTES.dashboard }, { label: '3D Campus Map', path: ROUTES.petaKampus }, { label: 'Kelola' }]}
        actions={
          <Link
            to={ROUTES.petaKampus}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong px-3 text-sm font-medium text-ink-primary transition-colors hover:bg-surface-hover"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Kembali ke peta
          </Link>
        }
      />

      {state.status === 'loading' ? (
        <div className="flex flex-col gap-3" aria-label="Memuat data peta">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : state.status !== 'ready' ? (
        <CampusMapStateView state={state} onRetry={refetch} />
      ) : (
        <>
          <Alert variant="info" title="Mode baca — perubahan belum bisa disimpan dari sini">
            Data peta saat ini berasal dari {CAMPUS_MAP_SOURCE === 'api' ? 'API backend' : 'konfigurasi lokal di repositori (src/campus-map/data)'} dan
            berkas <code className="font-mono">public/{state.bundle.campus.manifestPath}</code>. Untuk mengganti placeholder dengan model asli: siapkan GLB,
            periksa di bawah, lalu tambahkan berkas dan entri manifestnya lewat proses rilis. Unggah langsung, riwayat versi, dan audit menunggu
            endpoint backend.
          </Alert>
          <ModelStatusTable data={state.bundle.data} manifest={state.bundle.models.manifest} />
          <ManifestCheck campus={state.bundle.campus} data={state.bundle.data} manifest={state.bundle.models.manifest} problem={state.bundle.models.problem} />
          <GlbWorkbench data={state.bundle.data} manifest={state.bundle.models.manifest} />
        </>
      )}
    </div>
  )
}
