<?php

return [
    'admin' => env('ADMIN_UI', 'legacy'),
    'user' => env('USER_UI', 'legacy'),
    // Only fresh installers write the version. Missing or unknown means upgrade.
    'install_version' => env('PANEL_INSTALL_VERSION'),
    'preferences' => [
        'language' => env('PANEL_LANGUAGE_ENABLED', false),
        'display' => env('PANEL_DISPLAY_TIME_ENABLED', false),
        'account' => env('PANEL_ACCOUNT_PREFERENCES_ENABLED', false),
    ],
];
