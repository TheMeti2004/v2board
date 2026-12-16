<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class FailedJobsMigrationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        require_once database_path('migrations/2019_08_19_000000_create_failed_jobs_table.php');
    }

    public function test_empty_database_and_existing_failures_survive_repeated_migration(): void
    {
        $migration = new \CreateFailedJobsTable();
        $migration->up();
        $this->assertTrue(Schema::hasTable('failed_jobs'));
        DB::table('failed_jobs')->insert([
            'connection' => 'redis', 'queue' => 'stat', 'payload' => '{}', 'exception' => 'fixture',
        ]);
        $migration->up();
        $migration->down();
        $migration->up();
        $this->assertSame(['fixture'], DB::table('failed_jobs')->pluck('exception')->all());
    }

    public function test_incompatible_table_is_reported_without_overwriting_it(): void
    {
        DB::statement('CREATE TABLE failed_jobs (id INTEGER PRIMARY KEY)');
        DB::table('failed_jobs')->insert(['id' => 1]);
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('Existing failed_jobs table');
        try {
            (new \CreateFailedJobsTable())->up();
        } finally {
            $this->assertSame(1, DB::table('failed_jobs')->value('id'));
        }
    }
}
