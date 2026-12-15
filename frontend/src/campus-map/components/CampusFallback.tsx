import { MonitorX, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/Button'

export interface CampusFallbackProps {
  reason: 'no-webgl' | 'crashed'
  detail?: string | null
  onRetry?: () => void
}

/**
 * Pengganti kanvas bila WebGL tidak tersedia atau adegan 3D gagal.
 * Direktori, pencarian, dan detail gedung tetap berfungsi di panel.
 */
export function CampusFallback({ reason, detail, onRetry }: CampusFallbackProps) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 cm-muted px-6 text-center" role="alert">
      <span className="flex size-12 items-center justify-center rounded-full bg-surface text-ink-tertiary shadow-card">
        <MonitorX className="size-6" aria-hidden />
      </span>
      <p className="text-sm font-semibold text-ink-primary">
        {reason === 'no-webgl' ? 'Perangkat atau browser ini tidak mendukung tampilan 3D (WebGL)' : 'Tampilan 3D berhenti bekerja'}
      </p>
      <p className="max-w-sm text-sm text-ink-secondary">
        {reason === 'no-webgl'
          ? 'Aktifkan akselerasi grafis di pengaturan browser atau gunakan browser lain. Daftar gedung dan informasinya tetap bisa dibuka lewat panel.'
          : 'Memori grafis perangkat mungkin penuh. Informasi gedung tetap bisa dibuka lewat panel.'}
      </p>
      {detail && <p className="max-w-sm text-xs text-ink-tertiary">{detail}</p>}
      {onRetry && (
        <Button variant="outline" size="sm" leftIcon={<RotateCcw className="size-4" />} onClick={onRetry}>
          Muat ulang tampilan 3D
        </Button>
      )}
    </div>
  )
}
