<?php

namespace Modules\Integration\Sources;

use Illuminate\Support\Facades\DB;

/**
 * Menjumlahkan item tagihan KEU per kategori pelaporan PDDikti
 * (fee_components.pddikti_category: entry_fee | term_fee). Tagihan batal
 * tidak dihitung. Null bila tidak ada tagihan (bukan 0 — tidak mengarang data).
 */
final class FeeAggregator
{
    public static function forStudent(string $studentId, ?string $academicTermId, string $category): ?string
    {
        $query = DB::table('invoice_items')
            ->join('invoices', 'invoices.id', '=', 'invoice_items.invoice_id')
            ->join('fee_components', 'fee_components.id', '=', 'invoice_items.fee_component_id')
            ->where('invoices.student_id', $studentId)
            ->where('invoices.status', '!=', 'cancelled')
            ->where('fee_components.pddikti_category', $category);

        if ($academicTermId !== null) {
            $query->where('invoices.academic_term_id', $academicTermId);
        }

        if (! $query->exists()) {
            return null;
        }

        return number_format((float) $query->sum('invoice_items.amount'), 2, '.', '');
    }
}
