<?php

namespace Svenps\LaravelUi\Tests;

use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\File;
use Illuminate\Support\MessageBag;
use Illuminate\Support\ViewErrorBag;
use Orchestra\Testbench\TestCase;
use Svenps\LaravelUi\Ui;
use Svenps\LaravelUi\UiServiceProvider;

class UiTest extends TestCase
{
    protected function getPackageProviders($app): array
    {
        return [UiServiceProvider::class];
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->app->usePublicPath(sys_get_temp_dir().'/laravel-ui-'.bin2hex(random_bytes(6)));
        view()->share('errors', new ViewErrorBag);
        $this->artisan('view:clear');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory(public_path());
        parent::tearDown();
    }

    public function test_the_manifest_matches_the_built_files(): void
    {
        $manifest = json_decode(file_get_contents(Ui::distPath().'/manifest.json'), true);
        $package = json_decode(file_get_contents(__DIR__.'/../package.json'), true);

        $this->assertSame($package['version'], $manifest['version']);
        foreach ($manifest['files'] as $path => $hash) {
            $this->assertSame($hash, substr(hash_file('sha256', Ui::distPath().'/'.$path), 0, 12), $path);
        }
    }

    public function test_publishing_replaces_an_earlier_version(): void
    {
        $this->artisan('ui:publish')->assertSuccessful();
        $this->assertFileEquals(Ui::distPath().'/minicss/minicss.min.css', public_path('vendor/ui/minicss/minicss.min.css'));

        file_put_contents(public_path('vendor/ui/oud.js'), 'oud');
        $this->artisan('ui:publish')->assertSuccessful();
        $this->assertFileDoesNotExist(public_path('vendor/ui/oud.js'));
    }

    public function test_publishing_never_wipes_a_folder_of_the_app(): void
    {
        File::ensureDirectoryExists(public_path('css'));
        file_put_contents(public_path('css/app.css'), 'eigen');

        foreach (['css', '', '../public'] as $path) {
            config(['ui.path' => $path]);
            $this->artisan('ui:publish')->assertFailed();
        }
        $this->assertStringEqualsFile(public_path('css/app.css'), 'eigen');
    }

    public function test_urls_carry_the_content_hash(): void
    {
        $html = Blade::render('<x-ui::styles /><x-ui::scripts />');

        $this->assertMatchesRegularExpression('#/vendor/ui/minicss/minicss\.min\.css\?v=[0-9a-f]{12}"#', $html);
        $this->assertStringContainsString('/vendor/ui/editor/editor.css?v=', $html);
        $this->assertMatchesRegularExpression('#"minicss":"http://localhost/vendor/ui/minicss/minicss\.js\?v=[0-9a-f]{12}"#', $html);
        $this->assertStringNotContainsString('editor.js', $html);
        $this->assertStringNotContainsString('editor.css', Blade::render('<x-ui::styles :editor="false" />'));
    }

    public function test_the_editor_script_is_loaded_once_and_only_when_needed(): void
    {
        Blade::anonymousComponentPath(__DIR__.'/views');

        $html = Blade::render('<x-layout><x-ui::editor name="a" /><x-ui::editor name="b" /></x-layout>');

        $this->assertSame(1, substr_count($html, 'editor/editor.js?v='));
        $this->assertLessThan(strpos($html, '</head>'), strpos($html, 'editor/editor.js?v='));
    }

    public function test_the_editor_escapes_its_value_and_options(): void
    {
        $html = Blade::render('<x-ui::editor name="tekst" :label="$l" :value="$v" />', ['l' => '"><script>x', 'v' => '"><b>']);

        $this->assertStringNotContainsString('<script>x', $html);
        $this->assertStringNotContainsString('"><b>', $html);
        $this->assertStringContainsString('name="tekst"', $html);
    }

    public function test_the_editor_shows_errors_of_nested_fields(): void
    {
        view()->share('errors', (new ViewErrorBag)->put('default', new MessageBag(['vragen.0.tekst' => 'Verplicht veld.'])));

        $this->assertStringContainsString('Verplicht veld.', Blade::render('<x-ui::editor name="vragen[0][tekst]" />'));
    }

    public function test_an_unknown_preset_is_reported(): void
    {
        $this->expectExceptionMessage('Onbekende editor-preset [fout]');
        Blade::render('<x-ui::editor name="a" preset="fout" />');
    }
}
