import { useEffect, useState } from 'react'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Eye, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card } from '@/components/ui/Card'
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { Modal } from '@/components/ui/Modal'
import { Alert } from '@/components/ui/Alert'
import { ListPagination } from '@/components/ui/ListPagination'
import { usePaginatedList } from '@/hooks/usePaginatedList'
import { usePermission } from '@/hooks/usePermission'
import { courseService, questionBankService } from '@/services/academicService'
import type { NormalizedApiError } from '@/services/api'
import { applyServerErrors } from '@/utils/applyServerErrors'
import type { Course, QuestionBankItem } from '@/types/academic'
import { ROUTES } from '@/constants/routes'

/**
 * Bank soal (spec §7) — kumpulan soal pilihan ganda yang dapat dipakai ulang
 * lintas ujian, terlepas dari satu ujian tertentu. Soal di sini diterapkan
 * ke ujian tertentu lewat tombol "Terapkan dari Bank Soal" di halaman detail
 * ujian (ExamDetailPage) — lihat examQuestionService.applyBank.
 */
export function QuestionBankPage() {
  const canManage = usePermission(['question_bank.create', 'question_bank.update'])
  const canDelete = usePermission('question_bank.delete')

  const list = usePaginatedList<QuestionBankItem>({ fetcher: questionBankService.index })
  const [searchInput, setSearchInput] = useState('')
  const [courses, setCourses] = useState<Course[] | null>(null)
  const [topics, setTopics] = useState<string[]>([])
  const [topicsReloadToken, setTopicsReloadToken] = useState(0)
  const [viewTarget, setViewTarget] = useState<QuestionBankItem | null>(null)
  const [editTarget, setEditTarget] = useState<QuestionBankItem | 'new' | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<QuestionBankItem | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const courseFilter = list.filter.course_id ?? ''
  const topicFilter = list.filter.topic ?? ''
  const keyStatusFilter = list.filter.answer_key_status ?? ''

  useEffect(() => {
    courseService
      .index({ per_page: 200 })
      .then((result) => setCourses(result.data))
      .catch(() => setCourses([]))
  }, [])

  // Pilihan filter kategori mengikuti mata kuliah yang sedang difilter, dan
  // dimuat ulang setelah simpan/hapus karena kategori bisa bertambah/hilang.
  useEffect(() => {
    questionBankService
      .topics(courseFilter || undefined)
      .then(setTopics)
      .catch(() => setTopics([]))
  }, [courseFilter, topicsReloadToken])

  const reload = () => {
    list.refetch()
    setTopicsReloadToken((token) => token + 1)
  }

  const changeCourseFilter = (courseId: string) => {
    // Kategori terpilih bisa tidak ada di mata kuliah lain — ikut dikosongkan.
    list.setFilter((current) => {
      const next = { ...current }

      delete next.course_id
      delete next.topic

      if (courseId) {
        next.course_id = courseId
      }

      return next
    })
  }

  const changeTopicFilter = (topic: string) => {
    list.setFilter((current) => {
      const next = { ...current }

      delete next.topic

      if (topic) {
        next.topic = topic
      }

      return next
    })
  }

  const changeKeyStatusFilter = (status: string) => {
    list.setFilter((current) => {
      const next = { ...current }

      delete next.answer_key_status

      if (status) {
        next.answer_key_status = status
      }

      return next
    })
  }

  const handleDelete = async () => {
    if (!deleteTarget) {
      return
    }

    setDeleteError(null)
    setIsDeleting(true)

    try {
      await questionBankService.remove(deleteTarget.id)
      setDeleteTarget(null)
      reload()
    } catch (error) {
      setDeleteError((error as NormalizedApiError).message ?? 'Gagal menghapus soal.')
    } finally {
      setIsDeleting(false)
    }
  }

  const columns: DataTableColumn<QuestionBankItem>[] = [
    {
      header: 'Pertanyaan',
      // DataTable memakai whitespace-nowrap; soal panjang harus membungkus
      // supaya kolom lain (kategori, kunci, aksi) tetap terlihat.
      className: 'min-w-72 max-w-xl whitespace-normal',
      cell: (row) => <span className="line-clamp-2">{row.question_text}</span>,
    },
    {
      header: 'Mata Kuliah',
      cell: (row) =>
        row.course_name ? (
          <div>
            <p>{row.course_name}</p>
            {row.course_code && <p className="text-xs text-ink-tertiary">{row.course_code}</p>}
          </div>
        ) : (
          '-'
        ),
    },
    { header: 'Kategori', cell: (row) => (row.topic ? <Badge variant="primary">{row.topic}</Badge> : '-') },
    {
      header: 'Kunci',
      cell: (row) => (
        <div className="flex items-center gap-2">
          <span>{correctLetter(row) ?? '-'}</span>
          {hasPendingAnswerKey(row) && <Badge variant="warning">Perlu verifikasi</Badge>}
        </div>
      ),
    },
    { header: 'Poin', cell: (row) => row.points },
    {
      header: 'Dipakai',
      cell: (row) => (
        <Badge variant={row.usage_count && row.usage_count > 0 ? 'info' : 'neutral'}>
          {row.usage_count ?? 0} ujian
        </Badge>
      ),
    },
    {
      header: 'Aksi',
      cell: (row: QuestionBankItem) => (
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" aria-label="Lihat soal" onClick={() => setViewTarget(row)}>
            <Eye className="size-4" />
          </Button>
          {canManage && (
            <Button variant="ghost" size="sm" onClick={() => setEditTarget(row)}>
              Ubah
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              aria-label="Hapus soal"
              onClick={() => {
                setDeleteError(null)
                setDeleteTarget(row)
              }}
            >
              <Trash2 className="size-4 text-danger" />
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Bank Soal"
        description="Kumpulan soal pilihan ganda yang dapat dipakai ulang di berbagai ujian."
        breadcrumb={[{ label: 'Dashboard', path: ROUTES.dashboard }, { label: 'Akademik' }, { label: 'Bank Soal' }]}
        actions={
          canManage && (
            <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditTarget('new')}>
              Tambah Soal
            </Button>
          )
        }
      />

      <Card noPadding>
        <form
          className="flex flex-wrap items-end gap-3 border-b border-border p-3"
          onSubmit={(event) => {
            event.preventDefault()
            list.setSearch(searchInput.trim())
          }}
        >
          <Input
            label="Cari"
            placeholder="Teks pertanyaan..."
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <Button type="submit" variant="outline">
            Cari
          </Button>
          <div className="min-w-56">
            <Select
              label="Mata Kuliah"
              disabled={courses === null}
              value={courseFilter}
              onChange={(event) => changeCourseFilter(event.target.value)}
              options={[
                { value: '', label: courses === null ? 'Memuat...' : 'Semua mata kuliah' },
                ...(courses ?? []).map((course) => ({ value: course.id, label: `${course.code} - ${course.name}` })),
              ]}
            />
          </div>
          <div className="min-w-56">
            <Select
              label="Kategori"
              value={topicFilter}
              onChange={(event) => changeTopicFilter(event.target.value)}
              options={[{ value: '', label: 'Semua kategori' }, ...topics.map((topic) => ({ value: topic, label: topic }))]}
            />
          </div>
          <div className="min-w-48">
            <Select
              label="Status Kunci"
              value={keyStatusFilter}
              onChange={(event) => changeKeyStatusFilter(event.target.value)}
              options={[
                { value: '', label: 'Semua status' },
                { value: 'pending_verification', label: 'Perlu verifikasi' },
                { value: 'verified', label: 'Terverifikasi' },
              ]}
            />
          </div>
        </form>

        {list.error ? (
          <Alert variant="danger" className="m-4">
            {list.error}
          </Alert>
        ) : (
          <DataTable
            columns={columns}
            data={list.data}
            rowKey={(row) => row.id}
            emptyMessage={list.isLoading ? 'Memuat...' : 'Tidak ada soal yang cocok.'}
          />
        )}

        <ListPagination meta={list.meta} page={list.page} onPageChange={list.setPage} itemLabel="soal" />
      </Card>

      {viewTarget && <QuestionBankItemDetailModal item={viewTarget} onClose={() => setViewTarget(null)} />}

      {editTarget && (
        <QuestionBankItemFormModal
          item={editTarget === 'new' ? null : editTarget}
          courses={courses}
          topics={topics}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            setEditTarget(null)
            reload()
          }}
        />
      )}

      <Modal open={deleteTarget !== null} onClose={() => setDeleteTarget(null)} title="Hapus Soal">
        {deleteError && (
          <Alert variant="danger" className="mb-4" onDismiss={() => setDeleteError(null)}>
            {deleteError}
          </Alert>
        )}
        <p className="text-sm text-ink-secondary">Yakin ingin menghapus soal ini dari bank soal?</p>
        <p className="mt-2 line-clamp-3 text-sm font-medium text-ink-primary">{deleteTarget?.question_text}</p>
        <p className="mt-2 text-xs text-ink-tertiary">
          Soal yang sudah diterapkan ke ujian tetap ada di ujian tersebut. Tindakan ini tidak dapat dibatalkan.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Batal
          </Button>
          <Button variant="danger" isLoading={isDeleting} onClick={handleDelete}>
            Hapus
          </Button>
        </div>
      </Modal>
    </div>
  )
}

/** Label opsi A, B, C, ... sesuai urutan (order_index) — sama dengan lembar soal. */
function optionLetter(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1)
}

function sortedOptions(item: QuestionBankItem) {
  return [...(item.options ?? [])].sort((a, b) => a.order_index - b.order_index)
}

function correctLetter(item: QuestionBankItem): string | null {
  const index = sortedOptions(item).findIndex((option) => option.is_correct)

  return index === -1 ? null : optionLetter(index)
}

/** Kunci masih kandidat — soal belum bisa diterapkan ke ujian (lihat AnswerKeyStatus di backend). */
function hasPendingAnswerKey(item: QuestionBankItem): boolean {
  return item.answer_key_status === 'pending_verification'
}

/**
 * Pratinjau satu soal beserta kunci jawabannya. Halaman ini hanya terbuka
 * bagi pemegang question_bank.read (staf/dosen, tidak pernah mahasiswa).
 */
function QuestionBankItemDetailModal({ item, onClose }: { item: QuestionBankItem; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="Detail Soal" className="max-w-xl">
      <div className="flex flex-wrap gap-2 text-xs text-ink-tertiary">
        <span>{item.course_name ? `${item.course_code ?? ''} ${item.course_name}`.trim() : 'Tanpa mata kuliah'}</span>
        {item.topic && <Badge variant="primary">{item.topic}</Badge>}
        <span>{item.points} poin</span>
      </div>

      {hasPendingAnswerKey(item) && (
        <Alert variant="warning" className="mt-3">
          Kunci jawaban soal ini masih kandidat dan belum diverifikasi dosen. Soal belum dapat diterapkan ke ujian
          sampai kuncinya diperiksa dan ditandai terverifikasi lewat tombol Ubah.
        </Alert>
      )}

      <p className="mt-3 whitespace-pre-line text-sm text-ink-primary">{item.question_text}</p>

      <ol className="mt-4 flex flex-col gap-2">
        {sortedOptions(item).map((option, index) => (
          <li
            key={option.id}
            className={
              option.is_correct
                ? 'flex items-start gap-2 rounded-lg border border-success bg-success/10 p-2 text-sm'
                : 'flex items-start gap-2 rounded-lg border border-border p-2 text-sm'
            }
          >
            <span className="font-semibold">{optionLetter(index)}.</span>
            <span className="flex-1">{option.option_text}</span>
            {option.is_correct && (
              <Badge variant={hasPendingAnswerKey(item) ? 'warning' : 'success'}>
                {hasPendingAnswerKey(item) ? 'Kunci kandidat' : 'Kunci jawaban'}
              </Badge>
            )}
          </li>
        ))}
      </ol>

      <div className="mt-5 flex justify-end">
        <Button variant="outline" onClick={onClose}>
          Tutup
        </Button>
      </div>
    </Modal>
  )
}

const itemSchema = z.object({
  course_id: z.string(),
  topic: z
    .string()
    .max(100, 'Kategori maksimal 100 karakter.')
    .refine((topic) => !topic.includes(','), 'Kategori tidak boleh mengandung koma.'),
  question_text: z.string().min(1, 'Pertanyaan wajib diisi.'),
  points: z.number().min(0, 'Poin tidak boleh negatif.'),
  options: z
    .array(z.object({ option_text: z.string().min(1, 'Opsi wajib diisi.'), is_correct: z.boolean() }))
    .min(2, 'Minimal 2 opsi jawaban.')
    .refine((options) => options.filter((o) => o.is_correct).length === 1, {
      message: 'Setiap soal harus memiliki tepat satu jawaban benar.',
    }),
  // Hanya dikirim untuk soal yang kuncinya masih kandidat.
  answer_key_verified: z.boolean(),
})

type ItemFormValues = z.infer<typeof itemSchema>

function QuestionBankItemFormModal({
  item,
  courses,
  topics,
  onClose,
  onSaved,
}: {
  item: QuestionBankItem | null
  courses: Course[] | null
  topics: string[]
  onClose: () => void
  onSaved: () => void
}) {
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ItemFormValues>({
    resolver: zodResolver(itemSchema),
    defaultValues: {
      course_id: item?.course_id ?? '',
      topic: item?.topic ?? '',
      question_text: item?.question_text ?? '',
      points: item ? Number(item.points) : 1,
      options: item?.options?.length
        ? sortedOptions(item).map((o) => ({ option_text: o.option_text, is_correct: o.is_correct }))
        : [
            { option_text: '', is_correct: true },
            { option_text: '', is_correct: false },
          ],
      answer_key_verified: false,
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'options' })
  const options = watch('options')
  const isKeyPending = item !== null && hasPendingAnswerKey(item)

  const onSubmit = async (values: ItemFormValues) => {
    setFormError(null)

    const { answer_key_verified: answerKeyVerified, ...fieldValues } = values
    const payload = { ...fieldValues, course_id: values.course_id || null, topic: values.topic.trim() || null }

    try {
      if (item) {
        await questionBankService.update(item.id, isKeyPending ? { ...payload, answer_key_verified: answerKeyVerified } : payload)
      } else {
        await questionBankService.create(payload)
      }
      onSaved()
    } catch (error) {
      setFormError(applyServerErrors(error as NormalizedApiError, setError))
    }
  }

  return (
    <Modal open onClose={onClose} title={item ? 'Ubah Soal Bank' : 'Tambah Soal ke Bank'} className="max-w-xl">
      {formError && (
        <Alert variant="danger" className="mb-4" onDismiss={() => setFormError(null)}>
          {formError}
        </Alert>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Select
          label="Mata Kuliah (opsional)"
          placeholder={courses === null ? 'Memuat...' : 'Tidak terkait mata kuliah tertentu'}
          disabled={courses === null}
          options={(courses ?? []).map((course) => ({ value: course.id, label: `${course.name} (${course.code})` }))}
          {...register('course_id')}
        />
        <Input
          label="Kategori (opsional)"
          placeholder="Mis. Database dan SQL"
          list="question-bank-topic-options"
          error={errors.topic?.message}
          {...register('topic')}
        />
        <datalist id="question-bank-topic-options">
          {topics.map((topic) => (
            <option key={topic} value={topic} />
          ))}
        </datalist>
        <Textarea
          label="Pertanyaan"
          rows={3}
          placeholder="Tulis pertanyaan soal di sini..."
          error={errors.question_text?.message}
          {...register('question_text')}
        />
        <Input
          type="number"
          step="0.01"
          min={0}
          label="Poin"
          error={errors.points?.message}
          {...register('points', { valueAsNumber: true })}
        />

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-ink-primary">Opsi Jawaban</p>
          {errors.options?.root?.message && <p className="text-xs text-danger">{errors.options.root.message}</p>}
          {errors.options?.message && <p className="text-xs text-danger">{errors.options.message}</p>}

          {fields.map((field, index) => (
            <div key={field.id} className="flex items-center gap-2">
              <span className="w-4 text-sm font-semibold text-ink-secondary">{optionLetter(index)}</span>
              <input
                type="radio"
                name="correct-option"
                checked={options[index]?.is_correct ?? false}
                onChange={() => {
                  options.forEach((_, i) => setValue(`options.${i}.is_correct`, i === index))
                }}
                className="size-4 accent-[var(--color-primary)]"
              />
              {/* Input meneruskan className ke <input>, bukan pembungkusnya —
                  div ini yang mengisi sisa lebar baris. */}
              <div className="min-w-0 flex-1">
                <Input
                  placeholder={`Opsi ${optionLetter(index)}`}
                  error={errors.options?.[index]?.option_text?.message}
                  {...register(`options.${index}.option_text`)}
                />
              </div>
              {fields.length > 2 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => remove(index)}>
                  <Trash2 className="size-4 text-danger" />
                </Button>
              )}
            </div>
          ))}

          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<Plus className="size-4" />}
            className="self-start"
            onClick={() => append({ option_text: '', is_correct: false })}
          >
            Tambah Opsi
          </Button>
        </div>

        {isKeyPending && (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950">
            <p className="text-xs text-ink-secondary">
              Kunci jawaban soal ini masih kandidat (soal impor tanpa kunci resmi). Pilih opsi yang benar di atas, lalu
              centang di bawah agar soal dapat diterapkan ke ujian.
            </p>
            <Checkbox label="Kunci jawaban sudah saya periksa dan benar" {...register('answer_key_verified')} />
          </div>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            Simpan
          </Button>
        </div>
      </form>
    </Modal>
  )
}
