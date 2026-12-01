<?php

namespace App\Console\Commands;

use App\Models\WaitlistEntry;
use Illuminate\Console\Command;

class ExpireWaitlist extends Command
{
    protected $signature = 'app:expire-waitlist';

    protected $description = 'Marca como vencidas las entradas de lista de espera de días que ya pasaron.';

    public function handle(): int
    {
        $updated = WaitlistEntry::whereIn('status', [WaitlistEntry::STATUS_WAITING, WaitlistEntry::STATUS_NOTIFIED])
            ->whereDate('date', '<', now()->toDateString())
            ->update(['status' => WaitlistEntry::STATUS_EXPIRED]);

        $this->info("Entradas vencidas: {$updated}");

        return self::SUCCESS;
    }
}
