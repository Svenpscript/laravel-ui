{{-- Zet dit in de head, vóór elk modulescript. Daarna werkt: import { initForms } from 'minicss'.
     De editor staat vóór de app-scripts: zijn controle bij verzenden moet eerst lopen. --}}
@inject('ui', 'Svenps\LaravelUi\Ui')
<script type="importmap">{!! json_encode(['imports' => ['minicss' => $ui->asset('minicss/minicss.js')]], JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) !!}</script>
@stack('ui-editor')
