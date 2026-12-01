<?php

namespace App\Console\Commands;

use App\Models\Redemption;
use Illuminate\Console\Command;

class ExpireRedemptions extends Command
{
    protected $signature = 'app:expire-redemptions';

    protected $description = 'Marca como vencidos los canjes pendientes cuya fecha de vencimiento ya pasó.';

    public function handle(): int
    {
        $updated = Redemption::where('status', 'pending')
            ->whereNotNull('expires_at')
            ->where('expires_at', '<', now())
            ->update(['status' => 'expired']);

        $this->info("Canjes vencidos: {$updated}");

        return self::SUCCESS;
    }
}
