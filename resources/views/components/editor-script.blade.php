{{-- Laadt de editor op deze pagina, één keer. <x-ui::editor> doet dit zelf; gebruik dit alleen rond eigen opmaak. --}}
@once
    @push('ui-editor')
        <script src="{{ app(\Svenps\LaravelUi\Ui::class)->asset('editor/editor.js') }}" defer></script>
    @endpush
@endonce
