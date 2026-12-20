<?php

namespace Modules\Integration\Console;

use App\Support\Http\Exceptions\ConflictException;
use Illuminate\Console\Command;
use Modules\Integration\Enums\MappingStatus;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Services\SyncEngine;
use Modules\Integration\Support\AsTenant;
use Modules\Tenancy\Models\University;

/**
 * Sinkronisasi terjadwal: membuat & mengajukan batch. Operasi TULIS tetap
 * berhenti di PENDING_APPROVAL (butuh persetujuan manusia); hanya operasi
 * baca/tautkan yang langsung diantrekan.
 */
class IntegrationSyncCommand extends Command
{
    protected $signature = 'integration:sync {university : kode universitas} {provider : kode provider} {internal_entity} {external_entity} {--filter=* : filter key=value}';

    protected $description = 'Membuat batch sinkronisasi terjadwal (operasi tulis menunggu persetujuan).';

    public function handle(SyncEngine $engine): int
    {
        $university = University::query()->where('code', $this->argument('university'))->firstOrFail();
        $filters = [];

        foreach ((array) $this->option('filter') as $pair) {
            [$key, $value] = array_pad(explode('=', (string) $pair, 2), 2, null);

            if ($key !== null && $value !== null) {
                $filters[$key] = $value;
            }
        }

        return AsTenant::run($university->id, function () use ($engine, $filters): int {
            $provider = IntegrationProvider::query()->where('code', $this->argument('provider'))->firstOrFail();
            $mapping = IntegrationMapping::query()->where('provider_code', $provider->code)
                ->where('internal_entity', $this->argument('internal_entity'))->where('external_entity', $this->argument('external_entity'))
                ->where('status', MappingStatus::Active->value)->latest('version')->first();

            if ($mapping === null) {
                $this->error('Mapping aktif tidak ditemukan.');

                return self::FAILURE;
            }

            try {
                $batch = $engine->submit($engine->createBatch($provider, $mapping, $filters, null, 'scheduled'), null);
            } catch (ConflictException $e) {
                $this->warn($e->getMessage());

                return self::FAILURE;
            }

            $this->info("Batch {$batch->id}: {$batch->status->value} ({$batch->valid_records} valid, {$batch->invalid_records} tidak valid).");

            return self::SUCCESS;
        });
    }
}
