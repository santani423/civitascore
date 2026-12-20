<?php

/*
 * clamd TIRUAN untuk test protokol INSTREAM/PING (bukan antivirus).
 * Pemakaian: php fake-clamd.php <port> <jumlah-koneksi>
 * Data yang memuat penanda PMB-TEST-MALWARE-MARKER dijawab "FOUND"; data yang
 * memuat PMB-TEST-ERROR dijawab galat; selebihnya "OK".
 */

$server = stream_socket_server('tcp://127.0.0.1:'.(int) $argv[1], $errno, $error);
if ($server === false) {
    fwrite(STDERR, $error);
    exit(1);
}
fwrite(STDOUT, "ready\n");

$exactly = function ($conn, int $n): string {
    $data = '';
    while (strlen($data) < $n) {
        $part = fread($conn, $n - strlen($data));
        if ($part === false || $part === '') {
            return $data;
        }
        $data .= $part;
    }

    return $data;
};

for ($i = 0; $i < (int) ($argv[2] ?? 5); $i++) {
    $conn = @stream_socket_accept($server, 20);
    if ($conn === false) {
        break;
    }

    $command = '';
    while (! str_contains($command, "\0")) {
        $c = fread($conn, 1);
        if ($c === false || $c === '') {
            break;
        }
        $command .= $c;
    }

    if ($command === "zPING\0") {
        fwrite($conn, "PONG\0");
        fclose($conn);

        continue;
    }

    $data = '';
    while (true) {
        $header = $exactly($conn, 4);
        if (strlen($header) < 4) {
            break;
        }
        $length = unpack('N', $header)[1];
        if ($length === 0) {
            break;
        }
        $data .= $exactly($conn, $length);
    }

    $reply = match (true) {
        str_contains($data, 'PMB-TEST-MALWARE-MARKER') => "stream: Pmb.Test.Marker FOUND\0",
        str_contains($data, 'PMB-TEST-ERROR') => "INSTREAM size limit exceeded. ERROR\0",
        default => "stream: OK\0",
    };
    fwrite($conn, $reply);
    fclose($conn);
}
