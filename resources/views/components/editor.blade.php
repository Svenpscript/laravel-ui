@props([
    'name',
    'value' => '',
    'preset' => null,
    'id' => null,
    'label' => null,
    'hideLabel' => false,
    'autosave' => false,
    'saveUrl' => null,
    'uploadUrl' => null,
    'maxLength' => null,
    'showError' => true,
    'options' => [],
])
@inject('ui', 'Svenps\LaravelUi\Ui')
@php
    $preset ??= config('ui.editor.default_preset');
    $settings = config('ui.editor.presets.'.$preset)
        ?? throw new InvalidArgumentException("Onbekende editor-preset [{$preset}] in config/ui.php.");
    $uploadRoute = config('ui.editor.upload_route');
    $uploadUrl ??= $uploadRoute && ($settings['allow_images'] ?? false) ? route($uploadRoute) : null;

    // Veldnamen als vragen[0][tekst] horen bij de foutsleutel vragen.0.tekst.
    $errorKey = trim(str_replace(['[]', '[', ']'], ['', '.', ''], $name), '.');
    $editorId = $id ?? 'editor-'.trim(preg_replace('/[^A-Za-z0-9_-]+/', '-', $name), '-');
    $editorOptions = array_filter([
        'name' => $name,
        'settings' => $settings,
        'label' => $label ?? 'Tekst',
        'autosave' => (bool) $autosave,
        'saveUrl' => $saveUrl,
        'uploadUrl' => $uploadUrl,
        'maxLength' => $maxLength,
        ...$options,
    ], fn ($option) => $option !== null);
@endphp
@once
    @push('ui-editor')
        <script src="{{ $ui->asset('editor/editor.js') }}" defer></script>
    @endpush
@endonce
<div {{ $attributes->class(['content-editor']) }} id="{{ $editorId }}-editor" data-content-editor="{{ json_encode($editorOptions, JSON_THROW_ON_ERROR) }}">
    @if ($label)
        <label data-editor-label @if ($hideLabel) class="sr-only" @endif>{{ $label }}</label>
    @endif
    <input type="hidden" id="{{ $editorId }}" name="{{ $name }}" value="{{ $value ?? '' }}" data-editor-input>
    <div data-editor-mount></div>
    @if ($showError)
        @error($errorKey)
            <small id="{{ $editorId }}-error" class="error" data-editor-error>{{ $message }}</small>
        @enderror
    @endif
    <small data-editor-status role="status" aria-live="polite">Editor laden…</small>
</div>
