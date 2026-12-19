<?php

namespace App\Support;

use App\Utils\Helper;
use DomainException;
use PDO;
use Throwable;

/** Shared by the interactive installer and the explicitly requested local Docker bootstrap. */
final class FreshInstallation
{
    public static function requireNewFile(string $path): void
    {
        if (file_exists($path) || is_link($path) || !is_writable(dirname($path))) {
            throw new DomainException('Existing configuration or unwritable directory. Use docs/release.md for upgrades.');
        }
    }

    public static function install(array $db, string $email, string $password, string $path, string $contents): void
    {
        self::requireNewFile($path);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 64 || strlen($password) < 16) {
            throw new DomainException('Invalid administrator details.');
        }
        $database = $db['database'];
        if (!preg_match('/\A[a-zA-Z0-9_.:-]+\z/', $db['host']) ||
            !preg_match('/\A[a-zA-Z0-9_-]{1,64}\z/', $database) ||
            in_array(strtolower($database), ['mysql', 'sys', 'information_schema', 'performance_schema'], true) ||
            !filter_var($db['port'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]) ||
            $db['username'] === '' || $db['password'] === '') {
            throw new DomainException('Expected a dedicated MySQL database and account.');
        }
        [$statements, $tables] = self::schema();
        // Keep the identity check, advisory lock and DDL on a single connection without automatic reconnects.
        $dsn = "mysql:host={$db['host']};port={$db['port']};dbname=$database;charset=utf8mb4";
        $pdo = new PDO($dsn, $db['username'], $db['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            (PHP_VERSION_ID >= 80400 ? \Pdo\Mysql::ATTR_MULTI_STATEMENTS : PDO::MYSQL_ATTR_MULTI_STATEMENTS) => false,
        ]);
        [$actual, $account] = $pdo->query('SELECT DATABASE(), CURRENT_USER()')->fetch(PDO::FETCH_NUM);
        if ($actual !== $database || substr($account, 0, strrpos($account, '@')) !== $db['username']) {
            throw new DomainException('MySQL database or authenticated account mismatch.');
        }
        $lock = $pdo->prepare('SELECT GET_LOCK(?, 0)');
        $lock->execute([hash('sha256', 'v2board-install-' . strtolower($database))]);
        if ((int) $lock->fetchColumn() !== 1) {
            throw new DomainException('Another installation is in progress.');
        }
        self::checkPrivileges($pdo, $database);
        if ($pdo->query('SHOW FULL TABLES')->fetchColumn() !== false) {
            throw new DomainException('Database is not empty. Preserve its contents and check the installation.');
        }
        // MySQL commits DDL independently. Stop on the first failure and never drop or retry a table.
        foreach ($statements as $statement) {
            $pdo->exec($statement);
        }
        $created = $pdo->query('SHOW FULL TABLES')->fetchAll(PDO::FETCH_COLUMN);
        sort($created);
        sort($tables);
        if ($created !== $tables) {
            throw new DomainException('Unexpected schema after creation. Inspect the partial installation.');
        }

        $pdo->beginTransaction();
        try {
            $insert = $pdo->prepare('INSERT INTO v2_user (email, password, uuid, token, is_admin, created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, ?, ?)');
            $now = time();
            $insert->execute([$email, password_hash($password, PASSWORD_BCRYPT), Helper::guid(true), Helper::guid(), $now, $now]);
            self::writePrivateFile($path, $contents);
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $error;
        }
    }

    private static function checkPrivileges(PDO $pdo, string $database): void
    {
        // Require schema-wide visibility. A table-level grant could hide existing objects.
        $required = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'REFERENCES'];
        foreach ($pdo->query('SHOW GRANTS FOR CURRENT_USER') as $row) {
            if (!preg_match('/^GRANT (.+?) ON (.+?)\.\* TO /i', $row[0], $parts)) {
                continue;
            }
            $scope = str_replace('\\_', '_', trim($parts[2], chr(96)));
            if ($scope !== '*' && $scope !== $database) {
                continue;
            }
            if ($parts[1] === 'ALL PRIVILEGES') {
                return;
            }
            $required = array_diff($required, explode(', ', $parts[1]));
        }
        if ($required) {
            throw new DomainException('Missing database-wide SELECT, INSERT, UPDATE, DELETE, CREATE or REFERENCES grants.');
        }
    }

    private static function schema(): array
    {
        $sql = file_get_contents(database_path('install.sql'));
        // The tracked dump has one statement terminator per line and only full-line comments.
        $sql = preg_replace('/^--[^\r\n]*/m', '', $sql);
        $statements = preg_split('/;[ \t]*(?:\r?\n|\z)\s*/', trim($sql), -1, PREG_SPLIT_NO_EMPTY);
        $tables = [];
        foreach ($statements as $statement) {
            if (preg_match('/\ACREATE TABLE \x60([a-z0-9_]+)\x60 \(/', $statement, $matches)) {
                $tables[] = $matches[1];
            } elseif (!in_array($statement, [
                'SET NAMES utf8', "SET time_zone = '+00:00'", 'SET foreign_key_checks = 0',
                "SET sql_mode = 'NO_AUTO_VALUE_ON_ZERO'", 'SET NAMES utf8mb4',
            ], true)) {
                throw new DomainException('Unexpected statement in database/install.sql.');
            }
        }
        if (count(array_unique($tables)) !== 29 || count($tables) !== 29 ||
            array_diff(['v2_user', 'v2_user_preference'], $tables)) {
            throw new DomainException('Incomplete installation schema.');
        }
        return [$statements, $tables];
    }

    private static function writePrivateFile(string $path, string $contents): void
    {
        $mask = umask(0077);
        try {
            $file = fopen($path, 'xb');
        } finally {
            umask($mask);
        }
        if (!$file) {
            throw new DomainException('Could not create the private file.');
        }
        try {
            if (fwrite($file, $contents) !== strlen($contents) || !fflush($file)) {
                throw new DomainException('Could not finish writing the private file.');
            }
        } finally {
            fclose($file);
        }
    }
}
