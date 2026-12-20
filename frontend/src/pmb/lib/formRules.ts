/**
 * Port TypeScript dari `Modules\Admission\Support\FormRuleEvaluator::passes()`.
 *
 * Bentuk aturan: {"all":[cond...]} | {"any":[cond...]} | cond, dengan
 * cond = {"field": "...", "op": "eq|neq|in|not_in|gt|lt|filled", "value": ...}.
 *
 * Semantik sengaja meniru PHP (cast `(string)`, `is_numeric`, `data_get`
 * bertitik) agar field yang tampil di portal sama dengan field yang dihitung
 * wajib oleh server. Server tetap sumber kebenaran: evaluasi di sini hanya
 * untuk menyembunyikan/menampilkan isian secara langsung.
 */
import type { FormFieldSchema } from '@/pmb/api/types'

export type FormRule = Record<string, unknown> | null | undefined

type Context = Record<string, unknown>

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isEmptyArray(value: unknown): boolean {
  return (Array.isArray(value) && value.length === 0) || (isPlainObject(value) && Object.keys(value).length === 0)
}

/** Setara `(string) $value` di PHP untuk nilai hasil JSON. */
export function phpString(value: unknown): string {
  if (value === null || value === undefined || value === false) return ''
  if (value === true) return '1'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'object') return JSON.stringify(value)

  return String(value)
}

/** Setara `is_numeric()` PHP 8 (spasi di awal/akhir diizinkan, boolean bukan numerik). */
function phpIsNumeric(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'string') return false

  return /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/.test(value)
}

/** Setara `(float) $value` PHP: string dibaca dari awalan numeriknya. */
function phpFloat(value: unknown): number {
  if (typeof value === 'number') return value
  if (value === true) return 1
  if (value === null || value === undefined || value === false) return 0
  if (typeof value === 'string') {
    const match = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(value)

    return match ? Number.parseFloat(match[0]) : 0
  }

  return 0
}

/** Setara `(array) $value` PHP. */
function phpArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return []
  if (Array.isArray(value)) return value
  if (isPlainObject(value)) return Object.values(value)

  return [value]
}

/** Setara `data_get($context, 'a.b')` untuk kunci tanpa wildcard. */
function dataGet(target: unknown, path: string): unknown {
  let current: unknown = target

  for (const segment of path.split('.')) {
    if (Array.isArray(current) && /^\d+$/.test(segment)) {
      current = current[Number(segment)]
    } else if (isPlainObject(current) && Object.prototype.hasOwnProperty.call(current, segment)) {
      current = current[segment]
    } else {
      return null
    }
  }

  return current
}

export function evaluateRule(rule: FormRule, context: Context): boolean {
  if (rule === null || rule === undefined || isEmptyArray(rule)) return true
  if (!isPlainObject(rule)) return true

  if (rule.all !== null && rule.all !== undefined) {
    return phpArray(rule.all).every((condition) => evaluateRule(condition as FormRule, context))
  }

  if (rule.any !== null && rule.any !== undefined) {
    return phpArray(rule.any).some((condition) => evaluateRule(condition as FormRule, context))
  }

  if (typeof rule.field !== 'string') return true

  const actual = dataGet(context, rule.field)
  const expected = rule.value ?? null
  const op = (rule.op ?? 'eq') as string
  // Nilai larik (multiselect): eq/neq = berisi/tidak berisi; in/not_in = beririsan/tidak.
  const actualValues = Array.isArray(actual) ? actual.map(phpString) : [phpString(actual)]
  const expectedValues = phpArray(expected).map(phpString)
  const intersects = actualValues.some((v) => expectedValues.includes(v))

  switch (op) {
    case 'eq':
      return Array.isArray(actual) ? actualValues.includes(phpString(expected)) : phpString(actual) === phpString(expected)
    case 'neq':
      return Array.isArray(actual) ? !actualValues.includes(phpString(expected)) : phpString(actual) !== phpString(expected)
    case 'in':
      return intersects
    case 'not_in':
      return !intersects
    case 'gt':
      return phpIsNumeric(actual) && phpFloat(actual) > phpFloat(expected)
    case 'lt':
      return phpIsNumeric(actual) && phpFloat(actual) < phpFloat(expected)
    case 'filled':
      return actual !== null && actual !== undefined && actual !== '' && actual !== false && !isEmptyArray(actual)
    default:
      return true
  }
}

/**
 * Nilai jawaban seperti yang disimpan server (`ApplicationService::storeAnswer`):
 * boolean → '1'/'0', angka → string, larik tetap larik. Dipakai agar aturan
 * dinilai terhadap bentuk nilai yang sama dengan server.
 */
export function storedAnswerValue(value: unknown): unknown {
  if (value === null || value === undefined) return null
  if (Array.isArray(value)) return value
  if (typeof value === 'boolean') return value ? '1' : '0'

  return String(value)
}

/** Konteks aturan: konteks dasar server ditimpa nilai yang sedang diketik pendaftar. */
export function buildRuleContext(base: Context | undefined, overrides: Context, answers: Record<string, unknown>): Context {
  const context: Context = { ...(base ?? {}), ...overrides }

  for (const [key, value] of Object.entries(answers)) {
    // Jawaban sensitif tidak pernah dikirim ke peramban: penanda '••••' tetap dianggap terisi.
    context[key] = value === '••••' ? '••••' : storedAnswerValue(value)
  }

  return context
}

/** Field yang sedang tampil menurut `visibility_rule` (04 §D.3). */
export function visibleFields(fields: FormFieldSchema[], context: Context): FormFieldSchema[] {
  return fields.filter((f) => evaluateRule(f.visibility_rule, context))
}
