<?php

require_once __DIR__.'/../Support/helpers.php';

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Modules\Admission\Exceptions\DomainRuleException;
use Modules\Admission\Exceptions\ScannerUnavailableException;
use Modules\Admission\Models\OutboxEvent;
use Modules\Admission\Outbox\OutboxProcessor;
use Modules\Admission\Outbox\OutboxRecorder;
use Modules\Admission\Support\ClamAvScanner;
use Modules\Admission\Support\PmbFileStorage;
use Modules\Admission\Tests\Support\PmbWorld;
use Modules\FileManagement\Enums\FileUploadStatus;

/*
 * Audit temuan 11: adapter ClamAV (protokol INSTREAM) diuji terhadap clamd
 * TIRUAN (Tests/Fixtures/fake-clamd.php). Uji dengan ClamAV sungguhan
 * (signature nyata) dilakukan di staging — lihat PMB-PRODUCTION-READINESS.
 * Pemindai tidak tersedia ≠ bersih: berkas tertahan `scanning` lalu dipindai ulang.
 */

/** @return array{0: resource, 1: int} proses clamd tiruan & port-nya */
function startFakeClamd(int $connections = 10): array
{
    $probe = stream_socket_server('tcp://127.0.0.1:0');
    $port = (int) substr(strrchr(stream_socket_get_name($probe, false), ':'), 1);
    fclose($probe);

    $process = proc_open([PHP_BINARY, __DIR__.'/../Fixtures/fake-clamd.php', (string) $port, (string) $connections], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    expect(trim((string) fgets($pipes[1])))->toBe('ready');
    config(['pmb.virus_scanner' => ['driver' => 'clamav', 'clamav_socket' => null, 'clamav_host' => '127.0.0.1', 'clamav_port' => $port, 'timeout' => 5, 'chunk_bytes' => 1024]]);

    return [$process, $port];
}

function closedPort(): int
{
    $probe = stream_socket_server('tcp://127.0.0.1:0');
    $port = (int) substr(strrchr(stream_socket_get_name($probe, false), ':'), 1);
    fclose($probe);

    return $port;
}

function memoryStream(string $contents)
{
    $stream = fopen('php://memory', 'r+b');
    fwrite($stream, $contents);
    rewind($stream);

    return $stream;
}

it('menafsirkan balasan clamd secara ketat', function (): void {
    expect(ClamAvScanner::interpret("stream: OK\0"))->toBeTrue()
        ->and(ClamAvScanner::interpret("stream: Win.Test.EICAR_HDB-1 FOUND\0"))->toBeFalse();
    expect(fn () => ClamAvScanner::interpret("INSTREAM size limit exceeded. ERROR\0"))->toThrow(ScannerUnavailableException::class);
    expect(fn () => ClamAvScanner::interpret(''))->toThrow(ScannerUnavailableException::class);
});

it('memindai lewat INSTREAM bertahap (multi-potongan) dan menjawab PING', function (): void {
    [$process] = startFakeClamd(4);

    try {
        $scanner = new ClamAvScanner;
        expect($scanner->ping())->toBeTrue()
            ->and($scanner->scanStream(memoryStream(str_repeat('data aman ', 1000))))->toBeTrue()
            ->and($scanner->scanStream(memoryStream(str_repeat('x', 5000).'PMB-TEST-MALWARE-MARKER'.str_repeat('y', 5000))))->toBeFalse();
        expect(fn () => $scanner->scanStream(memoryStream('PMB-TEST-ERROR')))->toThrow(ScannerUnavailableException::class, 'tidak dikenali');
    } finally {
        proc_terminate($process);
    }
});

it('clamd tidak dapat dihubungi dianggap tidak tersedia, bukan bersih', function (): void {
    config(['pmb.virus_scanner' => ['driver' => 'clamav', 'clamav_host' => '127.0.0.1', 'clamav_port' => closedPort(), 'timeout' => 2]]);

    expect(fn () => (new ClamAvScanner)->scanStream(memoryStream('apa saja')))->toThrow(ScannerUnavailableException::class, 'tidak dapat dihubungi');
});

it('berkas PMB tertahan saat pemindai mati, lalu diputus oleh pemindaian ulang outbox', function (): void {
    Storage::fake('local');
    config(['pmb.storage_disk' => 'local']);
    $w = PmbWorld::create($this);
    $w->tenant();
    config(['pmb.virus_scanner' => ['driver' => 'clamav', 'clamav_host' => '127.0.0.1', 'clamav_port' => closedPort(), 'timeout' => 2]]);

    $pdf = fn (string $body) => UploadedFile::fake()->createWithContent('berkas.pdf', "%PDF-1.4\n{$body}\n%%EOF");
    $storage = app(PmbFileStorage::class);
    $safe = $storage->store($pdf('isi aman'), ['application/pdf'], 2048, ['uji']);
    $infected = $storage->store($pdf('PMB-TEST-MALWARE-MARKER'), ['application/pdf'], 2048, ['uji']);

    expect($safe->status)->toBe(FileUploadStatus::Scanning)->and($infected->status)->toBe(FileUploadStatus::Scanning);
    expect(fn () => $storage->temporaryUrl($safe))->toThrow(DomainRuleException::class, 'Berkas belum selesai dipindai');

    $events = OutboxEvent::query()->withoutGlobalScopes()->where('event_type', OutboxRecorder::DOCUMENT_SCAN)->get();
    expect($events)->toHaveCount(2);

    // Pemindai masih mati → percobaan ulang gagal, berkas tetap tertahan.
    OutboxEvent::query()->withoutGlobalScopes()->whereKey($events->pluck('id'))->update(['available_at' => now()->subSecond()]);
    expect(app(OutboxProcessor::class)->processOne($events[0]->getKey()))->toBeFalse();
    expect($safe->refresh()->status)->toBe(FileUploadStatus::Scanning);

    // Pemindai hidup kembali → putusan nyata.
    [$process] = startFakeClamd(4);
    try {
        OutboxEvent::query()->withoutGlobalScopes()->whereKey($events->pluck('id'))->update(['available_at' => now()->subSecond()]);
        foreach ($events as $event) {
            expect(app(OutboxProcessor::class)->processOne($event->getKey()))->toBeTrue();
        }
    } finally {
        proc_terminate($process);
    }

    expect($safe->refresh()->status)->toBe(FileUploadStatus::Clean)
        ->and($infected->refresh()->status)->toBe(FileUploadStatus::Rejected);
    expect($storage->temporaryUrl($safe))->toContain('signature=');
});
