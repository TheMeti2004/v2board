<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

class V2boardUpdate extends Command
{
    protected $signature = 'v2board:update';
    protected $description = 'Explain how to upgrade without replaying historical SQL';

    public function handle(): int
    {
        $this->error('Historical SQL replay is disabled. See docs/release.md for staged upgrades.');
        return 1;
    }
}
