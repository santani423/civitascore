<?php

namespace Modules\Integration\Providers;

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\ServiceProvider;
use Modules\Integration\Console\IntegrationHealthCheckCommand;
use Modules\Integration\Console\IntegrationInstallCommand;
use Modules\Integration\Console\IntegrationProcessCommand;
use Modules\Integration\Console\IntegrationReconcileCommand;
use Modules\Integration\Console\IntegrationSyncCommand;
use Modules\Integration\Services\CallLogger;
use Modules\Integration\Services\ProviderRegistry;
use Modules\Integration\Services\TokenManager;
use Modules\Integration\Sources\EntitySourceRegistry;

/**
 * Integration Layer (docs/integrasi/02). Migrasi & routes dimuat otomatis
 * oleh ModuleServiceProvider; di sini: binding, command, dan jadwal.
 */
class IntegrationServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(EntitySourceRegistry::class);
        $this->app->singleton(CallLogger::class);
        $this->app->singleton(TokenManager::class);
        $this->app->scoped(ProviderRegistry::class);
    }

    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->commands([
                IntegrationInstallCommand::class,
                IntegrationProcessCommand::class,
                IntegrationHealthCheckCommand::class,
                IntegrationReconcileCommand::class,
                IntegrationSyncCommand::class,
            ]);
        }

        $this->callAfterResolving(Schedule::class, function (Schedule $schedule): void {
            $schedule->command('integration:process')->everyMinute()->withoutOverlapping(10);
            $schedule->command('integration:health-check')->dailyAt('05:30')->withoutOverlapping(60);
            $schedule->command('integration:reconcile')->dailyAt('02:30')->withoutOverlapping(120);
        });
    }
}
