<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    /**
     * Pengaman: RefreshDatabase menjalankan `migrate:fresh` (DROP semua tabel).
     * Tolak sebelum itu terjadi bila koneksi bukan database test lokal —
     * mis. env DB_* tidak tertimpa sehingga `.env` (yang bisa menunjuk ke
     * database produksi) ikut terbaca.
     */
    protected function beforeRefreshingDatabase()
    {
        $connection = (string) config('database.default');
        $config = (array) config("database.connections.{$connection}");
        $driver = (string) ($config['driver'] ?? '');

        if ($driver === 'sqlite') {
            return;
        }

        $host = strtolower((string) ($config['host'] ?? ''));
        $database = strtolower((string) ($config['database'] ?? ''));
        $localHosts = ['127.0.0.1', 'localhost', '::1', 'mysql', 'mariadb', 'db'];

        if (! in_array($host, $localHosts, true) || ! str_contains($database, 'test')) {
            throw new RuntimeException("Test ditolak: koneksi [{$connection}] ke host [{$host}] database [{$database}] bukan database test lokal. Gunakan SQLite in-memory atau MySQL lokal dengan nama database berisi 'test'.");
        }
    }
}
