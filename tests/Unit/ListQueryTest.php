<?php

use App\Support\Http\ListQuery;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Modules\UserManagement\Models\Role;

test('an oversized per_page request is clamped to the maximum, not rejected', function () {
    Role::factory()->count(5)->create();

    $request = Request::create('/roles', 'GET', ['per_page' => 500]);

    $paginator = ListQuery::paginate(Role::query(), $request);

    expect($paginator->perPage())->toBe(100);
});

test('search only matches against explicitly allowed columns', function () {
    Role::factory()->create(['name' => 'Findable Role']);
    Role::factory()->create(['name' => 'Other Role']);

    $request = Request::create('/roles', 'GET', ['search' => 'Findable']);

    $paginator = ListQuery::paginate(Role::query(), $request, searchable: ['name']);

    expect($paginator->total())->toBe(1);
});

test('rows tied on the sort column are ordered by primary key, so pages never overlap', function () {
    // Kondisi roster seeder: semua baris punya created_at yang sama. Baris
    // dimasukkan dengan urutan id terbalik supaya urutan scan tabel bukan
    // urutan id. Tanpa pemecah seri, halaman mengikuti urutan sembarang
    // dari database.
    $createdAt = now()->startOfSecond();
    $ids = collect(range(1, 5))->map(fn () => (string) Str::ulid())->sort()->values();

    foreach ($ids->reverse() as $id) {
        Role::factory()->create(['id' => $id, 'created_at' => $createdAt, 'updated_at' => $createdAt]);
    }

    $page = function (int $page): array {
        // paginate() membaca ?page= dari request di container.
        $request = Request::create('/roles', 'GET', ['per_page' => 2, 'page' => $page]);
        app()->instance('request', $request);

        return collect(ListQuery::paginate(Role::query()->latest(), $request)->items())->pluck('id')->all();
    };

    expect([...$page(1), ...$page(2), ...$page(3)])->toBe($ids->all());
});

test('sort only applies to explicitly allowed columns', function () {
    Role::factory()->create(['name' => 'Z Role']);
    Role::factory()->create(['name' => 'A Role']);

    $request = Request::create('/roles', 'GET', ['sort' => 'name']);

    $paginator = ListQuery::paginate(Role::query(), $request, sortable: ['name']);

    expect($paginator->first()->name)->toBe('A Role');
});
