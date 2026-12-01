<?php

namespace App\Console\Commands;

use App\Services\DepositService;
use Illuminate\Console\Command;

class ExpireDeposits extends Command
{
    protected $signature = 'app:expire-deposits';

    protected $description = 'Libera los turnos apartados cuya seña no se pagó a tiempo.';

    public function handle(DepositService $deposits): int
    {
        $this->info('Turnos liberados: '.$deposits->expireStale());

        return self::SUCCESS;
    }
}
