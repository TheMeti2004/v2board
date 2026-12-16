<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class CreateFailedJobsTable extends Migration
{
    /**
     * Run the migrations.
     *
     * @return void
     */
    public function up()
    {
        // Both SQL installers already create this table without a migration entry.
        if (Schema::hasTable('failed_jobs')) {
            if (!Schema::hasColumns('failed_jobs', ['id', 'connection', 'queue', 'payload', 'exception', 'failed_at'])) {
                throw new RuntimeException('Existing failed_jobs table does not match the database queue driver.');
            }
            return;
        }

        Schema::create('failed_jobs', function (Blueprint $table) {
            $table->bigIncrements('id');
            $table->text('connection');
            $table->text('queue');
            $table->longText('payload');
            $table->longText('exception');
            $table->timestamp('failed_at')->useCurrent();
        });
    }

    /**
     * Reverse the migrations.
     *
     * @return void
     */
    public function down()
    {
        // The SQL installer and older workers share this table. Keep their failure history on rollback.
    }
}
