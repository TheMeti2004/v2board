<?php

return [
    // Explicit reverse proxy addresses or CIDR ranges. Direct requests trust none.
    'proxies' => array_values(array_filter(array_map('trim',
        explode(',', (string) env('TRUSTED_PROXIES', ''))
    ))),
];
