<?php

namespace Modules\Integration\Sources;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * Pembaca data internal One Atma untuk satu entitas integrasi. Source
 * hanya MEMBACA model modul pemilik data (Akademik, KEU, SDM) — modul
 * tersebut tidak diubah dan tidak bergantung pada Integration Layer.
 * Dipanggil dalam TenantContext aktif, jadi global scope tenant berlaku.
 */
abstract class EntitySource
{
    abstract public function entity(): string;

    abstract public function label(): string;

    /** Modul pemilik data (source of truth). */
    abstract public function module(): string;

    /**
     * Field internal yang tersedia untuk mapping.
     *
     * @return array<string, array{label: string, type: string, privacy: string}>
     */
    abstract public function fields(): array;

    /** @param  array<string, mixed>  $filters  @return Builder<Model> */
    abstract public function query(array $filters): Builder;

    abstract public function display(Model $model): string;

    /** @return array<string, mixed> */
    abstract public function attributes(Model $model): array;

    /** @return array<int, string> nama filter yang didukung */
    public function filters(): array
    {
        return ['ids'];
    }

    public function key(Model $model): string
    {
        return (string) $model->getKey();
    }

    public function find(string $id): ?Model
    {
        return $this->query([])->whereKey($id)->first();
    }

    /**
     * @param  Builder<Model>  $query
     * @param  array<string, mixed>  $filters
     * @param  array<string, string>  $columns  nama filter → kolom
     * @return Builder<Model>
     */
    protected function applyFilters(Builder $query, array $filters, array $columns): Builder
    {
        if (! empty($filters['ids']) && is_array($filters['ids'])) {
            $query->whereIn($query->getModel()->getQualifiedKeyName(), array_values($filters['ids']));
        }

        foreach ($columns as $filter => $column) {
            $value = $filters[$filter] ?? null;

            if ($value !== null && $value !== '') {
                $query->where($column, $value);
            }
        }

        return $query;
    }

    /** @return array{label: string, type: string, privacy: string} */
    protected static function f(string $label, string $type = 'string', string $privacy = 'internal'): array
    {
        return ['label' => $label, 'type' => $type, 'privacy' => $privacy];
    }
}
