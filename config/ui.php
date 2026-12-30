<?php

return [

    // Submap van public/ waar "php artisan ui:publish" de bestanden zet. De map wordt bij elke update vervangen.
    'path' => 'vendor/ui',

    'editor' => [
        // Naam van de route die afbeeldingen ontvangt; null als geen enkele editor afbeeldingen toelaat.
        'upload_route' => null,

        'default_preset' => 'basic',

        // Knoppen per soort editor. Voeg eigen presets toe in de gepubliceerde config.
        'presets' => [
            'basic' => [
                'heading_levels' => [1, 2, 3],
                'bold' => true,
                'italic' => true,
                'bullet_list' => true,
                'ordered_list' => true,
                'link' => true,
                'allow_images' => false,
                'allow_tables' => false,
            ],
        ],
    ],

];
