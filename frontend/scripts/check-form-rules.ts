/**
 * Uji kesetaraan evaluator aturan tampil portal dengan server.
 * Jalankan: node --experimental-strip-types scripts/check-form-rules.ts
 * Fixture yang sama diuji di PHP oleh FormRuleParityTest.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateRule } from '../src/pmb/lib/formRules.ts'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = JSON.parse(readFileSync(resolve(here, '../../app/Modules/Admission/Tests/Fixtures/form-rules.json'), 'utf8')) as {
  cases: Array<{ rule: Record<string, unknown> | null; context: Record<string, unknown>; expected: boolean }>
}

const failures = fixture.cases.flatMap((c, i) => {
  const actual = evaluateRule(c.rule, c.context)

  return actual === c.expected ? [] : [`#${i} diharapkan ${c.expected}, didapat ${actual}: ${JSON.stringify(c)}`]
})

if (failures.length > 0) {
  console.error(failures.join('\n'))
  process.exit(1)
}

console.log(`OK — ${fixture.cases.length} kasus aturan tampil sama dengan server.`)
