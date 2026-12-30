<?php

namespace Svenps\LaravelUi\Console;

use Illuminate\Console\Command;
use Illuminate\Filesystem\Filesystem;
use Svenps\LaravelUi\Ui;

class PublishCommand extends Command
{
    protected $signature = 'ui:publish';

    protected $description = 'Zet de bestanden van laravel-ui in de publieke map';

    public function handle(Filesystem $files, Ui $ui): int
    {
        $path = trim((string) config('ui.path'), '/');
        $target = public_path($path);

        // De doelmap wordt vervangen. Wis daarom nooit een map die niet van deze package is.
        if ($path === '' || str_contains($path, '..')) {
            $this->components->error('Stel in config/ui.php een eigen submap van public in.');

            return self::FAILURE;
        }
        if ($files->isDirectory($target) && ! $files->isEmptyDirectory($target) && ! $files->exists($target.'/manifest.json')) {
            $this->components->error("public/{$path} bevat andere bestanden en is niet overschreven.");

            return self::FAILURE;
        }

        $files->deleteDirectory($target);
        if (! $files->copyDirectory(Ui::distPath(), $target)) {
            $this->components->error("Kopiëren naar public/{$path} is mislukt.");

            return self::FAILURE;
        }

        $this->components->info("laravel-ui {$ui->version()} staat in public/{$path}.");

        return self::SUCCESS;
    }
}
