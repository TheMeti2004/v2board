<?php

namespace App\Console\Commands;

use App\Support\FreshInstallation;
use DomainException;
use Dotenv\Dotenv;
use Illuminate\Console\Command;
use Illuminate\Encryption\Encrypter;
use Throwable;

class V2boardInstall extends Command
{
    protected $signature = 'v2board:install {--db-port=3306 : MySQL port}
        {--operational-timezone=UTC : Fresh installation calendar (UTC or Asia/Shanghai)}';
    protected $description = 'Install on a new, empty MySQL database';

    public function handle(): int
    {
        try {
            $path = base_path('.env');
            FreshInstallation::requireNewFile($path);
            foreach (['.env.backup', '.local-admin.txt', '.local-demo.txt', 'config/v2board.php'] as $file) {
                if (file_exists(base_path($file)) || is_link(base_path($file))) {
                    throw new DomainException('Existing installation files detected. See docs/release.md.');
                }
            }
            if (!$this->input->isInteractive() || app()->environmentFilePath() !== $path ||
                app()->configurationIsCached()) {
                throw new DomainException('Use an interactive shell and a fresh configuration directory.');
            }
            if (!in_array($this->option('operational-timezone'), ['UTC', 'Asia/Shanghai'], true)) {
                throw new DomainException('Unsupported operational timezone.');
            }
            foreach (['DB_HOST','DB_DATABASE','DB_USERNAME','DB_PASSWORD','DB_PORT','DB_CONNECTION',
                'DB_SOCKET','DATABASE_URL','APP_KEY','PANEL_INSTALL_VERSION','PANEL_OPERATIONAL_TIMEZONE'] as $key) {
                if (getenv($key) !== false || isset($_ENV[$key]) || isset($_SERVER[$key])) {
                    throw new DomainException("Remove the external $key override before installation.");
                }
            }
            // PHP 8.2 can discard buffered answers if STDIN is inspected after the first prompt.
            $terminal = stream_isatty(STDIN);
            $db = [
                'host' => (string) $this->ask('MySQL host', '127.0.0.1'),
                'port' => (string) $this->option('db-port'),
                'database' => (string) $this->ask('New, empty database name'),
                'username' => (string) $this->ask('Database username'),
                'password' => (string) ($terminal
                    ? $this->secret('Database password', false)
                    : $this->ask('Database password')),
            ];
            $email = (string) $this->ask('Administrator email');
            $password = bin2hex(random_bytes(16));
            $key = 'base64:' . base64_encode(Encrypter::generateKey('AES-256-CBC'));
            $env = $this->environment([
                'APP_KEY' => $key,
                'DB_HOST' => $db['host'],
                'DB_PORT' => $db['port'],
                'DB_DATABASE' => $db['database'],
                'DB_USERNAME' => $db['username'],
                'DB_PASSWORD' => $db['password'],
            ]);
            FreshInstallation::install($db, $email, $password, $path, $env);
            $this->info('Installation complete. Save these credentials privately.');
            $this->line('Administrator email: ' . $email);
            $this->line('Administrator password: ' . $password);
            $this->line('Administrator path: /' . hash('crc32b', $key));
            return 0;
        } catch (DomainException $error) {
            $this->error($error->getMessage());
        } catch (Throwable $error) {
            // Database and dotenv exceptions can contain credentials. Never print their raw messages.
            $this->error('Installation failed. Check credentials and permissions, then inspect for partial tables or files.');
        }
        return 1;
    }

    private function environment(array $settings): string
    {
        $text = file_get_contents(base_path('.env.example'));
        foreach ($settings as $name => $value) {
            if (strpbrk($value, "\0\r\n") !== false || preg_match('/^\(?(?:true|false|null|empty)\)?$/i', $value) ||
                preg_match('/^([\'"]).*\1$/s', $value)) {
                throw new DomainException("Unsupported value for $name. Use a single line without reserved literals.");
            }
            $quoted = '"' . strtr($value, ['\\' => '\\\\', '"' => '\\"', '$' => '\\$']) . '"';
            $text = preg_replace_callback("/^{$name}=[^\r\n]*/m", static fn () => "$name=$quoted", $text, -1, $count);
            if ($count !== 1) {
                throw new DomainException("Expected one $name in .env.example.");
            }
        }
        // Keep this out of .env.example. Copying the template is not an install.
        $zone = $this->option('operational-timezone');
        $text = rtrim($text, "\r\n") . "\nPANEL_INSTALL_VERSION=1\nPANEL_OPERATIONAL_TIMEZONE=$zone\n";
        $parsed = Dotenv::parse($text);
        foreach (['DB_CONNECTION' => 'mysql', 'PANEL_INSTALL_VERSION' => '1', 'PANEL_OPERATIONAL_TIMEZONE' => $zone]
            + $settings as $name => $value) {
            if (($parsed[$name] ?? null) !== $value) {
                throw new DomainException("Could not verify $name in the generated environment.");
            }
        }
        return $text;
    }
}
