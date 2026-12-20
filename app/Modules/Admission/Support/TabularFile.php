<?php

namespace Modules\Admission\Support;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

/**
 * Membaca CSV (`,` atau `;`, BOM UTF-8, sel bertanda kutip boleh multibaris)
 * atau XLSX menjadi baris asosiatif ber-header huruf kecil. Dipakai impor yang
 * isinya bisa memuat baris baru (mis. teks soal CBT).
 */
final class TabularFile
{
    /**
     * @return array<int, array<string, string>>
     */
    public static function rows(UploadedFile $file, int $maxRows = 2000): array
    {
        $extension = strtolower($file->getClientOriginalExtension());
        $matrix = $extension === 'xlsx' ? SimpleXlsx::read($file->getRealPath()) : self::csv($file->getRealPath());
        $header = array_map(fn ($h) => mb_strtolower(trim((string) $h)), array_shift($matrix) ?? []);

        if ($header === [] || $header === ['']) {
            throw ValidationException::withMessages(['file' => 'Berkas kosong atau tanpa baris judul.']);
        }

        $rows = [];
        foreach ($matrix as $cells) {
            $cells = array_map(fn ($c) => trim((string) $c), (array) $cells);
            if (implode('', $cells) === '') {
                continue;
            }
            $rows[] = array_combine($header, array_pad(array_slice($cells, 0, count($header)), count($header), ''));
        }

        if (count($rows) > $maxRows) {
            throw ValidationException::withMessages(['file' => "Maksimal {$maxRows} baris per impor."]);
        }

        return $rows;
    }

    /**
     * @return array<int, array<int, string>>
     */
    private static function csv(string $path): array
    {
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            throw ValidationException::withMessages(['file' => 'Berkas tidak dapat dibaca.']);
        }

        try {
            $first = (string) fgets($handle);
            $delimiter = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
            rewind($handle);
            if (fread($handle, 3) !== "\xEF\xBB\xBF") {
                rewind($handle);
            }

            $matrix = [];
            while (($cells = fgetcsv($handle, null, $delimiter, '"', '')) !== false) {
                $matrix[] = array_map(fn ($c) => (string) $c, $cells);
            }

            return $matrix;
        } finally {
            fclose($handle);
        }
    }
}
