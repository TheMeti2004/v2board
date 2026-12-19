<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class UpgradePreferences extends Command
{
    protected $signature = 'v2board:preferences-upgrade {--apply : Create the missing table after backup and restore checks}';
    protected $description = 'Check or apply additive schema 001 for per-panel preferences';

    public function handle(): int
    {
        if (DB::getDriverName() !== 'mysql' || !Schema::hasColumns('v2_user', ['id', 'email', 'uuid', 'is_admin'])) {
            $this->error('Expected an existing V2Board MySQL installation.');
            return self::FAILURE;
        }
        $this->info('Database ' . DB::getDatabaseName());
        $table = 'v2_user_preference';
        if (!Schema::hasTable($table)) {
            if (!$this->option('apply')) {
                $this->info('001 pending. No changes made.');
                return self::SUCCESS;
            }
            DB::statement(file_get_contents(database_path('upgrades/001_user_preferences.sql')));
        }

        // IF NOT EXISTS must never silently adopt an unrelated or incomplete table.
        $columns = collect(Schema::getColumns($table))->keyBy('name');
        $primary = collect(Schema::getIndexes($table))->firstWhere('primary', true);
        $owner = collect(Schema::getForeignKeys($table))->firstWhere('columns', ['user_id']);
        if ($columns->pluck('type_name', 'name')->all() !== [
            'user_id' => 'int', 'panel' => 'varchar', 'preferences' => 'json', 'revision' => 'bigint',
        ] || $columns->contains('nullable', true)
            || $columns['panel']['type'] !== 'varchar(5)' || $columns['panel']['collation'] !== 'ascii_bin'
            || $columns['revision']['type'] !== 'bigint unsigned'
            || ($primary['columns'] ?? []) !== ['user_id', 'panel']
            || ($owner['foreign_table'] ?? '') !== 'v2_user' || ($owner['foreign_columns'] ?? []) !== ['id']
            || strtolower($owner['on_delete'] ?? '') !== 'cascade') {
            $this->error('Incompatible preferences table. Inspect it before enabling synchronization.');
            return self::FAILURE;
        }
        $this->info('001 ready. Roll back by disabling the feature and retaining the table.');
        return self::SUCCESS;
    }
}
