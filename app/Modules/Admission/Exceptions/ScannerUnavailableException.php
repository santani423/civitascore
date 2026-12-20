<?php

namespace Modules\Admission\Exceptions;

use RuntimeException;

/**
 * Pemindai antivirus tidak dapat memberi putusan (tidak terhubung, timeout,
 * respons galat). BUKAN berarti bersih: berkas tetap `scanning` dan dipindai
 * ulang lewat outbox (audit temuan 11).
 */
class ScannerUnavailableException extends RuntimeException {}
