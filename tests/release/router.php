<?php
// The trial changes the current symlink while the server is running.
if (getenv('APP_ENV') !== 'testing' || $_SERVER['HTTP_HOST'] !== '127.0.0.1:18080') {
    http_response_code(403);
    exit;
}
clearstatcache(true);
chdir('/site/current');
$uri = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
if (preg_match('~^/(?:assets|theme|build)/~', $uri)) {
    $file = realpath('public' . $uri);
    $types = ['js'=>'text/javascript', 'css'=>'text/css', 'png'=>'image/png', 'svg'=>'image/svg+xml',
        'woff2'=>'font/woff2', 'woff'=>'font/woff', 'jpg'=>'image/jpeg', 'ttf'=>'font/ttf'];
    $ext = pathinfo($file ?: '', PATHINFO_EXTENSION);
    if (!$file || !str_starts_with($file, '/site/') || !isset($types[$ext])) {
        http_response_code(404);
        exit;
    }
    header('Content-Type: ' . $types[$ext]);
    readfile($file);
    exit;
}
return require 'tests/e2e/router.php';
