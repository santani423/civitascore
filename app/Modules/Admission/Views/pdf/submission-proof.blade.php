@extends('admission::pdf._layout', ['title' => 'Bukti Pendaftaran '.$application->registration_number, 'universityName' => $application->university?->name])
@section('content')
<table>
    <tr>
        <td><h2 style="margin-top:0">BUKTI PENDAFTARAN</h2><div class="muted">{{ $application->period?->name }} — {{ $application->wave?->name }}</div></td>
        <td class="right" style="width:120px"><img src="{{ $qr }}" width="100" alt="QR verifikasi"></td>
    </tr>
</table>
<div class="box">
    <table>
        <tr><td style="width:35%">Nomor pendaftaran</td><td><strong style="font-size:16px">{{ $application->registration_number }}</strong></td></tr>
        <tr><td>Nama</td><td>{{ $application->account->profile?->full_name ?? $application->account->name }}</td></tr>
        <tr><td>Email</td><td>{{ $application->account->email }}</td></tr>
        <tr><td>Jalur masuk</td><td>{{ $application->admissionPath?->name }}</td></tr>
        @php($submittedAt = $application->first_submitted_at ?? $application->submitted_at)
        <tr><td>Tanggal kirim pertama</td><td>{{ $submittedAt ? $submittedAt->copy()->timezone('Asia/Jakarta')->format('d-m-Y H:i').' WIB' : '—' }}</td></tr>
        <tr><td>Status saat dicetak</td><td><span class="badge">{{ $status }}</span></td></tr>
    </table>
</div>
<h2>Pilihan program studi</h2>
<table class="grid">
    <tr><th style="width:12%">Pilihan</th><th>Program studi</th><th style="width:30%">Sistem kuliah</th></tr>
    @forelse ($choices as $choice)
        <tr><td>{{ $choice->priority }}</td><td>{{ $choice->studyProgram?->name }}</td><td>{{ $choice->studySystem?->name }}</td></tr>
    @empty
        <tr><td colspan="3" class="muted">Belum ada pilihan program studi.</td></tr>
    @endforelse
</table>
<p class="muted" style="margin-top:14px">Keaslian bukti ini dapat diperiksa dengan memindai kode QR atau membuka {{ $verificationUrl }}. Bukti pendaftaran bukan tanda kelulusan; pantau status di portal PMB.</p>
@endsection
