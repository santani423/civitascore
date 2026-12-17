import { useFloorPlan, type DetailedFloorSpec } from '../../building/registry'
import { PlanViewer } from './PlanViewer'

/** Isi dialog denah besar (2D ↔ 3D): klik ruang di sini memilihnya di adegan. */
export function PlanDialogContent({ spec }: { spec: DetailedFloorSpec | null }) {
  const state = useFloorPlan(spec)
  if (!spec) return <p className="text-sm text-ink-tertiary">Pilih lantai yang punya denah (Gedung A · Lantai 4).</p>
  if (!state || state.status === 'loading') return <p className="text-sm text-ink-tertiary">Memuat denah…</p>
  if (state.status === 'error') return <p className="text-sm text-amber-700">Denah gagal dimuat: {state.message}</p>
  return <PlanViewer spec={spec} data={state.data} large />
}
