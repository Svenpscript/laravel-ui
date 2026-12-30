<?php

namespace Svenps\LaravelUi;

use Illuminate\Support\ServiceProvider;
use Svenps\LaravelUi\Console\PublishCommand;

class UiServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/../config/ui.php', 'ui');
        $this->app->singleton(Ui::class);
    }

    public function boot(): void
    {
        $this->loadViewsFrom(__DIR__.'/../resources/views', 'ui');

        if ($this->app->runningInConsole()) {
            $this->commands([PublishCommand::class]);
            $this->publishes([__DIR__.'/../config/ui.php' => config_path('ui.php')], 'ui-config');
        }
    }
}
