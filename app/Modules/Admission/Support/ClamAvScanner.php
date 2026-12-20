<?php

namespace Modules\Admission\Support;

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Modules\Admission\Exceptions\ScannerUnavailableException;
use Modules\FileManagement\Contracts\VirusScanner;
use Modules\FileManagement\Models\FileUpload;

/**
 * Pemindai ClamAV lewat daemon `clamd` (audit temuan 11), protokol INSTREAM:
 * `zINSTREAM\0`, lalu potongan [panjang 4 bita big-endian][data], diakhiri
 * panjang 0; balasan `stream: OK` (bersih) atau `stream: <nama> FOUND`
 * (terinfeksi). Selain itu → ScannerUnavailableException (bukan "bersih").
 *
 * Koneksi: soket unix (`pmb.virus_scanner.clamav_socket`) atau TCP host:port.
 * Batas ukuran clamd (`StreamMaxLength`) harus ≥ batas unggah PMB (10 MB).
 */
class ClamAvScanner implements VirusScanner
{
    public function scan(FileUpload $upload): bool
    {
        $stream = Storage::disk($upload->disk)->readStream($upload->path);

        if (! is_resource($stream)) {
            throw new ScannerUnavailableException('Berkas tidak dapat dibaca untuk dipindai.');
        }

        try {
            return $this->scanStream($stream);
        } finally {
            fclose($stream);
        }
    }

    /**
     * @param  resource  $stream
     */
    public function scanStream($stream): bool
    {
        $socket = $this->connect();

        try {
            $this->write($socket, "zINSTREAM\0");
            $chunkBytes = max(1024, (int) config('pmb.virus_scanner.chunk_bytes', 8192));

            while (! feof($stream)) {
                $chunk = fread($stream, $chunkBytes);
                if ($chunk === false) {
                    throw new ScannerUnavailableException('Gagal membaca berkas saat pemindaian.');
                }
                if ($chunk !== '') {
                    $this->write($socket, pack('N', strlen($chunk)).$chunk);
                }
            }

            $this->write($socket, pack('N', 0));

            return self::interpret($this->read($socket));
        } finally {
            fclose($socket);
        }
    }

    public function ping(): bool
    {
        $socket = $this->connect();

        try {
            $this->write($socket, "zPING\0");

            return trim($this->read($socket), "\0\r\n ") === 'PONG';
        } finally {
            fclose($socket);
        }
    }

    public static function interpret(string $reply): bool
    {
        $reply = trim($reply, "\0\r\n ");

        if (preg_match('/^stream: OK$/', $reply)) {
            return true;
        }

        if (preg_match('/^stream: .+ FOUND$/', $reply)) {
            return false;
        }

        throw new ScannerUnavailableException('Balasan clamd tidak dikenali: '.Str::limit($reply, 120));
    }

    /** @return resource */
    private function connect()
    {
        $timeout = max(1, (int) config('pmb.virus_scanner.timeout', 30));
        $path = (string) config('pmb.virus_scanner.clamav_socket');
        $target = $path !== '' ? 'unix://'.$path : 'tcp://'.config('pmb.virus_scanner.clamav_host', '127.0.0.1').':'.(int) config('pmb.virus_scanner.clamav_port', 3310);
        $socket = @stream_socket_client($target, $errno, $error, $timeout);

        if ($socket === false) {
            throw new ScannerUnavailableException("clamd tidak dapat dihubungi ({$target}: {$error}).");
        }

        stream_set_timeout($socket, $timeout);

        return $socket;
    }

    /** @param  resource  $socket */
    private function write($socket, string $bytes): void
    {
        $written = 0;
        while ($written < strlen($bytes)) {
            $n = @fwrite($socket, substr($bytes, $written));
            if ($n === false || $n === 0) {
                throw new ScannerUnavailableException('Koneksi ke clamd terputus saat mengirim data.');
            }
            $written += $n;
        }
    }

    /** @param  resource  $socket */
    private function read($socket): string
    {
        $reply = '';
        while (! feof($socket) && ! str_contains($reply, "\0")) {
            $part = fread($socket, 4096);
            if ($part === false || ($part === '' && stream_get_meta_data($socket)['timed_out'])) {
                throw new ScannerUnavailableException('clamd tidak menjawab dalam batas waktu.');
            }
            $reply .= $part;
        }

        return $reply;
    }
}
