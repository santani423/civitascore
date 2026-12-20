<?php

use Illuminate\Support\Facades\Route;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Controllers\MappingController;
use Modules\Integration\Controllers\ProviderController;
use Modules\Integration\Controllers\SyncController;

/*
| Integration Center — integrasi sistem pendidikan nasional (docs/integrasi).
| Semua panggilan ke provider dilakukan backend; tidak ada endpoint yang
| mengembalikan rahasia/token. Kredensial hanya `integration_credentials.*`
| (role Integration Admin).
*/

$read = 'permission:integration_providers.read,integration_mappings.read,integration_sync.read';

// {code} dibatasi ke kode katalog (bukan pola global — modul lain tidak terpengaruh).
$codes = implode('|', array_map(fn (string $c) => preg_quote($c, '/'), ProviderCatalog::codes()));

Route::middleware(['auth:sanctum', 'tenant.access'])->prefix('integration')->where(['code' => $codes])->group(function () use ($read) {
    // Registry & dashboard
    Route::get('overview', [ProviderController::class, 'overview'])->middleware($read);
    Route::get('providers', [ProviderController::class, 'index'])->middleware($read);
    Route::get('providers/{code}', [ProviderController::class, 'show'])->middleware('permission:integration_providers.read');
    Route::put('providers/{code}', [ProviderController::class, 'update'])->middleware('permission:integration_providers.update');
    Route::post('providers/{code}/enable', [ProviderController::class, 'enable'])->middleware('permission:integration_providers.update');
    Route::post('providers/{code}/disable', [ProviderController::class, 'disable'])->middleware('permission:integration_providers.update');
    Route::post('providers/{code}/test-connection', [ProviderController::class, 'testConnection'])->middleware(['permission:integration_providers.update', 'throttle:10,1']);
    Route::get('providers/{code}/dictionary/{operation}', [ProviderController::class, 'dictionary'])->middleware(['permission:integration_mappings.update', 'throttle:20,1']);

    // Kredensial — khusus Integration Admin; respons selalu tersamar.
    Route::get('providers/{code}/credentials', [ProviderController::class, 'credentials'])->middleware('permission:integration_credentials.read');
    Route::post('providers/{code}/credentials', [ProviderController::class, 'storeCredential'])->middleware(['permission:integration_credentials.create,integration_credentials.update', 'throttle:10,1']);
    Route::post('credentials/{credential}/revoke', [ProviderController::class, 'revokeCredential'])->middleware('permission:integration_credentials.delete');

    // Data Mapping Center
    Route::get('entities', [MappingController::class, 'entities'])->middleware('permission:integration_mappings.read,integration_sync.create');
    Route::get('mappings', [MappingController::class, 'index'])->middleware('permission:integration_mappings.read,integration_sync.create');
    Route::post('mappings', [MappingController::class, 'store'])->middleware('permission:integration_mappings.create');
    Route::get('mappings/{mapping}', [MappingController::class, 'show'])->middleware('permission:integration_mappings.read');
    Route::put('mappings/{mapping}', [MappingController::class, 'update'])->middleware('permission:integration_mappings.update');
    Route::post('mappings/{mapping}/activate', [MappingController::class, 'activate'])->middleware('permission:integration_mappings.approve');
    Route::post('mappings/{mapping}/preview', [MappingController::class, 'preview'])->middleware(['permission:integration_sync.create,integration_mappings.update', 'throttle:30,1']);
    Route::get('providers/{code}/code-sets', [MappingController::class, 'codeSets'])->middleware('permission:integration_mappings.read');
    Route::get('providers/{code}/code-sets/{codeSet}', [MappingController::class, 'codeSet'])->middleware('permission:integration_mappings.read');
    Route::post('providers/{code}/code-sets/{codeSet}/pull', [MappingController::class, 'pullCodeSet'])->middleware(['permission:integration_mappings.update', 'throttle:10,1']);
    Route::put('providers/{code}/code-sets/{codeSet}/value-maps', [MappingController::class, 'saveValueMaps'])->middleware('permission:integration_mappings.update');

    // Sinkronisasi
    Route::get('batches', [SyncController::class, 'index'])->middleware('permission:integration_sync.read');
    Route::post('batches', [SyncController::class, 'store'])->middleware(['permission:integration_sync.create', 'throttle:20,1']);
    Route::get('batches/{batch}', [SyncController::class, 'show'])->middleware('permission:integration_sync.read');
    Route::get('batches/{batch}/records', [SyncController::class, 'records'])->middleware('permission:integration_sync.read');
    Route::post('batches/{batch}/submit', [SyncController::class, 'submit'])->middleware('permission:integration_sync.create');
    Route::post('batches/{batch}/approve', [SyncController::class, 'approve'])->middleware('permission:integration_sync.approve');
    Route::post('batches/{batch}/reject', [SyncController::class, 'reject'])->middleware('permission:integration_sync.approve');
    Route::post('batches/{batch}/cancel', [SyncController::class, 'cancel'])->middleware('permission:integration_sync.update,integration_sync.create');
    Route::get('approvals', [SyncController::class, 'approvals'])->middleware('permission:integration_sync.approve');
    Route::get('records/{record}', [SyncController::class, 'record'])->middleware('permission:integration_sync.read');
    Route::post('records/{record}/retry', [SyncController::class, 'retry'])->middleware(['permission:integration_sync.update', 'throttle:30,1']);
    Route::get('errors', [SyncController::class, 'errors'])->middleware('permission:integration_sync.read');
    Route::get('logs', [SyncController::class, 'logs'])->middleware('permission:integration_sync.read');
    Route::get('external-references', [SyncController::class, 'references'])->middleware('permission:integration_sync.read');
    Route::get('entity-status', [ProviderController::class, 'entityStatus'])->middleware('permission:integration_sync.read');
    Route::post('providers/{code}/reconcile', [SyncController::class, 'reconcile'])->middleware(['permission:integration_sync.update', 'throttle:10,1']);

    // Audit
    Route::get('audit', [SyncController::class, 'audit'])->middleware('permission:integration_audit.read');
});
