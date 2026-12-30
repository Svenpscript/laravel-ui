<?php

namespace Svenps\LaravelUi;

use InvalidArgumentException;

class Ui
{
    /** @var array{version: string, files: array<string, string>}|null */
    private ?array $manifest = null;

    public function version(): string
    {
        return $this->manifest()['version'];
    }

    /**
     * URL van een gepubliceerd bestand, met de hash van de inhoud als versie.
     */
    public function asset(string $path): string
    {
        $hash = $this->manifest()['files'][$path]
            ?? throw new InvalidArgumentException("laravel-ui bevat geen bestand [{$path}].");

        return asset(trim((string) config('ui.path'), '/').'/'.$path).'?v='.$hash;
    }

    public static function distPath(): string
    {
        return dirname(__DIR__).'/dist';
    }

    /** @return array{version: string, files: array<string, string>} */
    private function manifest(): array
    {
        return $this->manifest ??= json_decode(
            (string) file_get_contents(self::distPath().'/manifest.json'), true, flags: JSON_THROW_ON_ERROR,
        );
    }
}
