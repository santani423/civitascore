<?php

use Modules\Admission\Support\FormRuleEvaluator;

/*
 * Semantik aturan tampil dipatok oleh fixture bersama. Portal menilai aturan
 * yang sama di peramban (frontend/src/pmb/lib/formRules.ts) dan diuji dengan
 * fixture ini lewat `node --experimental-strip-types scripts/check-form-rules.ts`,
 * sehingga field yang tampil di portal = field yang dihitung wajib oleh server.
 */
it('menilai fixture aturan tampil sesuai hasil yang dipatok', function (): void {
    $fixture = json_decode((string) file_get_contents(__DIR__.'/../Fixtures/form-rules.json'), true, flags: JSON_THROW_ON_ERROR);

    expect($fixture['cases'])->not->toBeEmpty();

    foreach ($fixture['cases'] as $i => $case) {
        expect(FormRuleEvaluator::passes($case['rule'], $case['context']))
            ->toBe($case['expected'], "kasus #{$i}: ".json_encode($case));
    }
});
