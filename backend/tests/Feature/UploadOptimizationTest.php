<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Product;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class UploadOptimizationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        if (! function_exists('imagewebp')) {
            $this->markTestSkipped('El servidor de tests no tiene GD con WebP.');
        }
        $this->seed();
        Storage::fake('public');
        Storage::fake('local');
        Sanctum::actingAs(User::where('email', 'admin@creativebarbershop.test')->firstOrFail());
    }

    /** Foto "de celular": grande y con ruido, para que pese de verdad. */
    private function photo(string $name = 'foto.jpg', int $width = 3000, int $height = 2000): UploadedFile
    {
        $image = imagecreatetruecolor($width, $height);
        for ($i = 0; $i < 300; $i++) {
            $color = imagecolorallocate($image, random_int(0, 255), random_int(0, 255), random_int(0, 255));
            imagefilledrectangle($image, random_int(0, $width), random_int(0, $height), random_int(0, $width), random_int(0, $height), $color);
        }
        $path = tempnam(sys_get_temp_dir(), 'img').'.jpg';
        imagejpeg($image, $path, 95);
        imagedestroy($image);

        return new UploadedFile($path, $name, 'image/jpeg', null, true);
    }

    private function storedPath(string $url): string
    {
        return ltrim(substr((string) parse_url($url, PHP_URL_PATH), strlen('/storage/')), '/');
    }

    public function test_upload_is_resized_converted_and_lighter(): void
    {
        $res = $this->post('/api/admin/uploads', ['image' => $this->photo()], ['Accept' => 'application/json'])->assertOk();

        $path = $this->storedPath($res->json('url'));
        $this->assertStringEndsWith('.webp', $path);
        Storage::disk('public')->assertExists($path);
        [$width, $height] = getimagesizefromstring(Storage::disk('public')->get($path));
        $this->assertSame([1920, 1280], [$width, $height]);
        $this->assertLessThan($res->json('original_bytes'), $res->json('bytes'));
    }

    public function test_share_images_are_jpeg_and_duplicates_are_stored_once(): void
    {
        $photo = $this->photo();
        $first = $this->post('/api/admin/uploads', ['image' => $photo, 'purpose' => 'share'], ['Accept' => 'application/json'])->assertOk()->json('url');
        $again = $this->post('/api/admin/uploads', ['image' => $photo, 'purpose' => 'share'], ['Accept' => 'application/json'])->assertOk()->json('url');

        $this->assertStringEndsWith('.jpg', $first);
        $this->assertSame($first, $again);
        $this->assertCount(1, Storage::disk('public')->files('uploads'));
    }

    public function test_rejects_non_images_and_huge_files(): void
    {
        $this->post('/api/admin/uploads', ['image' => UploadedFile::fake()->create('doc.pdf', 100, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertStatus(422);
        $this->post('/api/admin/uploads', ['image' => UploadedFile::fake()->image('big.jpg')->size(9000)], ['Accept' => 'application/json'])
            ->assertStatus(422)->assertJsonValidationErrors('image');
    }

    public function test_purchase_photo_is_optimized_and_pdf_is_kept(): void
    {
        $product = Product::where('slug', 'pomada-mate')->value('id');
        $buy = fn (UploadedFile $document, string $number) => $this->post('/api/admin/purchases', [
            'document_number' => $number, 'purchased_at' => now()->toDateString(), 'document' => $document,
            'items' => [['product_id' => $product, 'quantity' => 1]],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data');

        $photo = $buy($this->photo('factura.jpg'), 'F-1');
        $this->assertSame('factura.webp', $photo['document_name']);

        $pdf = $buy(UploadedFile::fake()->create('factura.pdf', 200, 'application/pdf'), 'F-2');
        $this->assertSame('factura.pdf', $pdf['document_name']);

        $files = Storage::disk('local')->files('purchases');
        $this->assertCount(2, $files);
        $this->assertCount(1, array_filter($files, fn ($f) => str_ends_with($f, '.webp')));
    }

    public function test_clean_uploads_deletes_only_old_unused_files(): void
    {
        $disk = Storage::disk('public');
        $old = now()->subDays(5)->getTimestamp();
        foreach (['product.webp', 'setting.webp', 'orphan.webp', 'audit-only.webp', 'fresh.webp'] as $file) {
            $disk->put("uploads/{$file}", 'x');
            if ($file !== 'fresh.webp') {
                touch($disk->path("uploads/{$file}"), $old);
            }
        }
        Product::where('slug', 'pomada-mate')->update(['image_url' => 'http://localhost/storage/uploads/product.webp']);
        // En la configuración (JSON) la URL se guarda con las barras escapadas: uploads\/setting.webp
        Setting::updateOrCreate(['key' => 'test_images'], ['value' => ['hero' => 'http://localhost/storage/uploads/setting.webp']]);
        $this->assertStringContainsString('uploads\/setting.webp', (string) \DB::table('settings')->where('key', 'test_images')->value('value'));
        // Solo en el historial (el "antes" de un cambio): ya no se usa.
        AuditLog::create(['action' => 'product.updated', 'entity_type' => 'product', 'before' => ['image_url' => '/storage/uploads/audit-only.webp']]);

        $this->artisan('app:clean-uploads --dry-run')->expectsOutputToContain('Se borrarían 2 imagen(es)')->assertSuccessful();
        $this->assertCount(5, $disk->files('uploads'));

        $this->artisan('app:clean-uploads')->assertSuccessful();
        $left = array_map('basename', $disk->files('uploads'));
        sort($left);
        $this->assertSame(['fresh.webp', 'product.webp', 'setting.webp'], $left);
    }

    public function test_optimize_uploads_shrinks_existing_files_in_place(): void
    {
        $disk = Storage::disk('public');
        $disk->put('uploads/vieja.jpg', file_get_contents($this->photo()->getRealPath()));
        $before = $disk->size('uploads/vieja.jpg');

        $this->artisan('app:optimize-uploads')->assertSuccessful();

        $this->assertLessThan($before, $disk->size('uploads/vieja.jpg'));
        [$width] = getimagesizefromstring($disk->get('uploads/vieja.jpg'));
        $this->assertSame(1920, $width);
    }
}
