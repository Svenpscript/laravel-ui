{{-- Zet dit vóór het thema en de CSS van de app. --}}
@props(['editor' => true])
@inject('ui', 'Svenps\LaravelUi\Ui')
<link rel="stylesheet" href="{{ $ui->asset('minicss/minicss.min.css') }}">
@if ($editor)
<link rel="stylesheet" href="{{ $ui->asset('editor/editor.css') }}">
@endif
