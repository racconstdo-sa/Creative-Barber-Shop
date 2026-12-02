<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Redemption;
use App\Models\Reward;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Los canjes aplicados quedan a la vista del barbero y de administración. */
class RedemptionTrackingTest extends TestCase
{
    use RefreshDatabase;

    private User $client;

    private User $diego;

    private User $sofia;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $this->client = User::where('email', 'cliente@creativebarbershop.test')->firstOrFail();
        $this->diego = User::where('email', 'diego@creativebarbershop.test')->firstOrFail();
        $this->sofia = User::where('email', 'sofia@creativebarbershop.test')->firstOrFail();
        $this->admin = User::where('email', 'admin@creativebarbershop.test')->firstOrFail();
    }

    private function pending(string $rewardSlug = 'perfilado-barba-gratis'): Redemption
    {
        $reward = Reward::where('slug', $rewardSlug)->firstOrFail();

        return Redemption::create([
            'user_id' => $this->client->id,
            'reward_id' => $reward->id,
            'points_spent' => $reward->points_cost,
            'status' => 'pending',
            'expires_at' => now()->addDays(30),
        ]);
    }

    private function redeemAs(User $user, Redemption $redemption): void
    {
        Sanctum::actingAs($user);
        $this->postJson('/api/barber/redeem', ['code' => $redemption->code])->assertOk();
    }

    public function test_redeeming_records_who_applied_it_and_logs_it(): void
    {
        $redemption = $this->pending();
        Sanctum::actingAs($this->diego);

        $this->postJson('/api/barber/redeem', ['code' => $redemption->code])
            ->assertOk()
            ->assertJsonPath('message', 'Canje aplicado: Perfilado de barba para '.$this->client->name.'.');

        $redemption->refresh();
        $this->assertSame('used', $redemption->status);
        $this->assertSame($this->diego->id, $redemption->used_by);
        $this->assertSame($this->diego->barber_id, $redemption->barber_id);
        $this->assertTrue(AuditLog::where('action', 'redemption.used')->where('user_id', $this->diego->id)->exists());
    }

    public function test_barber_agenda_lists_only_their_redemptions_of_that_day(): void
    {
        $mine = $this->pending();
        $this->redeemAs($this->diego, $mine);
        $this->redeemAs($this->sofia, $this->pending('pomada-mate-gratis'));

        Sanctum::actingAs($this->diego);
        $today = $this->getJson('/api/barber/agenda')->assertOk()->json('redemptions');
        $this->assertCount(1, $today);
        $this->assertSame($mine->code, $today[0]['code']);
        $this->assertSame('Perfilado de barba', $today[0]['reward_name']);
        $this->assertSame($this->client->name, $today[0]['customer_name']);

        $tomorrow = Carbon::tomorrow()->toDateString();
        $this->assertCount(0, $this->getJson("/api/barber/agenda?date={$tomorrow}")->json('redemptions'));
    }

    public function test_admin_lists_redemptions_with_filters_and_totals(): void
    {
        $diegos = $this->pending();
        $this->redeemAs($this->diego, $diegos);
        $this->redeemAs($this->sofia, $this->pending('pomada-mate-gratis'));
        $this->pending('corte-clasico-gratis'); // pendiente

        Sanctum::actingAs($this->admin);
        $today = Carbon::today()->toDateString();

        $all = $this->getJson("/api/admin/redemptions?date_from={$today}&date_to={$today}")->assertOk();
        $this->assertSame(3, $all->json('summary.redemptions'));
        $this->assertSame(2, $all->json('summary.used'));
        $this->assertSame(1, $all->json('summary.pending'));

        $this->getJson("/api/admin/redemptions?barber_id={$this->diego->barber_id}")
            ->assertJsonPath('summary.redemptions', 1)
            ->assertJsonPath('data.0.code', $diegos->code)
            ->assertJsonPath('data.0.barber_name', $this->diego->barber->name)
            ->assertJsonPath('data.0.used_by_name', $this->diego->name);

        $this->getJson('/api/admin/redemptions?status=pending')->assertJsonPath('summary.redemptions', 1);
        $this->getJson('/api/admin/redemptions?q=pomada')->assertJsonPath('summary.redemptions', 1);

        $yesterday = Carbon::yesterday()->toDateString();
        $this->getJson("/api/admin/redemptions?date_to={$yesterday}")->assertJsonPath('summary.redemptions', 0);
        $this->getJson("/api/admin/redemptions?date_from={$today}&date_to={$yesterday}")->assertStatus(422);
    }

    public function test_admin_redemptions_require_permission(): void
    {
        Sanctum::actingAs($this->client);
        $this->getJson('/api/admin/redemptions')->assertForbidden();
    }

    public function test_cash_day_shows_redemptions_delivered_that_day(): void
    {
        $this->redeemAs($this->diego, $this->pending());

        Sanctum::actingAs($this->admin);
        $today = Carbon::today()->toDateString();
        $this->getJson("/api/admin/cash?date={$today}")
            ->assertOk()
            ->assertJsonCount(1, 'redemptions')
            ->assertJsonPath('redemptions.0.reward_name', 'Perfilado de barba');

        $this->getJson("/api/admin/cash?date={$today}&barber_id={$this->sofia->barber_id}")
            ->assertJsonCount(0, 'redemptions');
    }
}
