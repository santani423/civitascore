<?php

namespace Modules\Integration\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Http\ApiResponse;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Services\ProviderRegistry;

/** Basis controller Integration Center (pola KEU/PMB: envelope ApiResponse + paginasi). */
abstract class IntegrationController extends Controller
{
    protected function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }

    /** @param  callable(mixed): mixed|null  $map */
    protected function paginate(Builder $query, Request $request, ?callable $map = null, int $default = 25): JsonResponse
    {
        $perPage = max(1, min(100, (int) $request->integer('per_page', $default)));
        $page = $query->paginate($perPage);
        $items = $map ? $page->getCollection()->map($map)->values() : $page->getCollection()->values();

        return ApiResponse::success($items, meta: [
            'current_page' => $page->currentPage(),
            'per_page' => $page->perPage(),
            'total' => $page->total(),
            'last_page' => $page->lastPage(),
        ]);
    }

    protected function provider(string $code): IntegrationProvider
    {
        return app(ProviderRegistry::class)->provider($code);
    }
}
