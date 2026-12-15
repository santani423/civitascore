import { Building2, MapPinned, RotateCcw, ShieldAlert } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import type { CampusMapLoad } from '../hooks/useCampusMapData'

/**
 * Tampilan untuk status selain `loading`/`ready`: universitas belum dipilih,
 * bukan anggota, universitas tanpa peta, atau galat. Tidak pernah jatuh ke
 * peta universitas lain. Dipakai halaman peta (publik) & halaman kelola;
 * pesan untuk pengunjung tanpa login tidak menyebut fitur yang butuh login.
 */
export function CampusMapStateView({ state, onRetry }: { state: Exclude<CampusMapLoad, { status: 'loading' | 'ready' }>; onRetry: () => void }) {
  switch (state.status) {
    case 'tenant-error': {
      const { status, message } = state.error
      if (state.access === 'public') {
        if (status === 400 || status === 404) {
          return (
            <EmptyState
              icon={Building2}
              title="Universitas tidak dikenali"
              description="Halaman ini belum dapat menentukan universitas yang petanya akan ditampilkan. Buka peta dari situs resmi universitas Anda atau lewat tautan yang menyertakan kode kampus (…/peta-kampus?kampus=KODE)."
              className="rounded-xl border border-border bg-surface"
            />
          )
        }
        return (
          <Alert variant="danger" title="Identitas universitas gagal dimuat">
            <p>{message}</p>
            <p className="mt-1 text-xs">Peta tidak ditampilkan sebelum universitasnya diketahui.</p>
            <Button variant="outline" size="sm" className="mt-3" leftIcon={<RotateCcw className="size-4" />} onClick={onRetry}>
              Coba lagi
            </Button>
          </Alert>
        )
      }
      if (status === 400) {
        return (
          <EmptyState
            icon={Building2}
            title="Universitas belum dipilih"
            description="Peta kampus mengikuti universitas aktif. Pilih universitas terlebih dahulu (Super Admin: lewat Tenant Switcher), lalu buka halaman ini lagi."
            className="rounded-xl border border-border bg-surface"
          />
        )
      }
      if (status === 403) {
        return (
          <EmptyState
            icon={ShieldAlert}
            title="Akses peta ditolak"
            description={message || 'Anda tidak terdaftar pada universitas ini.'}
            className="rounded-xl border border-border bg-surface"
          />
        )
      }
      return (
        <Alert variant="danger" title="Universitas aktif tidak dapat dimuat">
          <p>{message}</p>
          <p className="mt-1 text-xs">Peta tidak ditampilkan sebelum universitas Anda diketahui.</p>
          <Button variant="outline" size="sm" className="mt-3" leftIcon={<RotateCcw className="size-4" />} onClick={onRetry}>
            Coba lagi
          </Button>
        </Alert>
      )
    }

    case 'no-campus':
      return (
        <EmptyState
          icon={MapPinned}
          title={`Peta 3D untuk ${state.university.name} belum tersedia`}
          description={
            state.university.access === 'public'
              ? 'Peta kampus untuk universitas ini belum dipublikasikan. Peta universitas lain tidak ditampilkan sebagai pengganti.'
              : 'Belum ada data peta kampus yang dikonfigurasi untuk universitas ini. Hubungi admin universitas Anda untuk menyiapkan data gedung dan model 3D.'
          }
          className="rounded-xl border border-border bg-surface"
        />
      )

    case 'error':
      return (
        <Alert variant="danger" title="Data peta kampus gagal dimuat">
          <p>{state.error.message}</p>
          <Button variant="outline" size="sm" className="mt-3" leftIcon={<RotateCcw className="size-4" />} onClick={onRetry}>
            Coba lagi
          </Button>
        </Alert>
      )
  }
}
