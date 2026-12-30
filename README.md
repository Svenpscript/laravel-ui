# laravel-ui

minicss en de md-svenps-ui-editor voor Laravel, in één Composer-package. De gebouwde bestanden zitten in de package: een app heeft geen Node of frontend-build nodig.

Vereist PHP 8.3 of nieuwer en Laravel 13.

## Installeren

Zolang de package niet op Packagist staat, voeg je de repo toe aan `composer.json`:

```json
"repositories": [
    { "type": "vcs", "url": "https://github.com/Svenpscript/laravel-ui" }
]
```

```sh
composer require svenps/laravel-ui
```

Voeg daarna `ui:publish` toe aan `post-autoload-dump`. Zo staan de juiste bestanden na elke `composer install` en `composer update` in `public/vendor/ui`, ook op de server:

```json
"post-autoload-dump": [
    "Illuminate\\Foundation\\ComposerScripts::postAutoloadDump",
    "@php artisan package:discover --ansi",
    "@php artisan ui:publish --ansi"
]
```

Zet `/public/vendor/ui` in `.gitignore`. Pas niets aan in die map: ze wordt bij elke update vervangen.

## Gebruiken

```blade
<head>
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <x-ui::styles />
    <link rel="stylesheet" href="{{ asset('css/theme.css') }}">
    <link rel="stylesheet" href="{{ asset('css/app.css') }}">
    <x-ui::scripts />
    <script type="module" src="{{ asset('js/app.js') }}"></script>
</head>
```

- `<x-ui::styles />` laadt minicss en de opmaak van de editor. Met `:editor="false"` laat je die laatste weg.
- `<x-ui::scripts />` maakt minicss bekend als module. De editor wordt alleen geladen op pagina's die hem gebruiken.

In `app.js`:

```js
import { initNavigation, initDialogs, initForms } from 'minicss';

initNavigation();
initDialogs();
initForms();
```

### Editor

```blade
<x-ui::editor name="description" label="Beschrijving" :value="old('description', $company->description)" />
```

De waarde is Markdown. Controleer ze altijd ook op de server en zet ze veilig om naar HTML.

| Attribuut | Betekenis |
| --- | --- |
| `preset` | Set knoppen uit `config/ui.php` |
| `hideLabel` | Label alleen voor schermlezers |
| `autosave`, `saveUrl` | Automatisch bewaren via `PATCH` |
| `uploadUrl` | Afbeeldingen ontvangen; standaard de route uit `ui.editor.upload_route` |
| `maxLength` | Maximale lengte van de Markdown |
| `showError` | Validatiefout onder het veld tonen |
| `options` | Andere opties van de editor, zoals `internalLinks` |

Heeft een app eigen opmaak rond de editor, zet dan `<x-ui::editor-script />` in dat component. Dat laadt alleen het script, één keer per pagina.

Eigen presets of een uploadroute stel je in na:

```sh
php artisan vendor:publish --tag=ui-config
```

De gebruiker kan het tekstveld vergroten met de hoek rechtsonder.

## Een update uitbrengen

1. Pas de broncode aan in `minicss/` of `editor/`.
2. Verhoog `version` in `package.json`: het laatste cijfer voor een fix, het middelste voor iets nieuws, het eerste als apps moeten worden aangepast.
3. Bouw en test:

    ```sh
    npm run setup     # alleen de eerste keer
    npm run build
    npm test
    npm run test:browser
    composer test
    ```

4. Commit alles, ook `dist/`, en maak een tag:

    ```sh
    git tag v1.0.1
    git push origin main v1.0.1
    ```

In elke app volstaat dan `composer update svenps/laravel-ui`. Elke URL bevat een hash van de inhoud, dus browsers laden de nieuwe versie meteen.

### Lokaal uitproberen vóór een release

Zet tijdelijk een pad naar deze map in de `composer.json` van de app en voer `composer update svenps/laravel-ui` uit. Commit dat niet.

```json
"repositories": [
    { "type": "path", "url": "../laravel-ui", "options": { "versions": { "svenps/laravel-ui": "1.0.0" } } }
]
```

Voer na een nieuwe build `php artisan ui:publish` uit in de app.

## Opbouw

| Map | Inhoud |
| --- | --- |
| `minicss/` | Broncode, demo en documentatie van minicss |
| `editor/` | Broncode en tests van de editor |
| `dist/` | Gebouwde bestanden die apps krijgen; niet met de hand wijzigen |
| `src/`, `resources/`, `config/` | De Laravel-package |

Houd `prosemirror-view` op 1.43.1 tot een nieuwere versie `npm run test:browser` doorstaat. In 1.44.4 tot en met 1.46.0 springt de cursor na Ctrl+Home terug naar de vorige plek. Versies vóór 1.42.3 hebben een beveiligingslek bij het plakken.

## Licentie

MIT. minicss is afgeleid van Pico CSS (`dist/minicss/LICENSE.pico`). De licenties van ProseMirror, markdown-it en hun dependencies staan in `dist/editor/LICENSES.txt`.
