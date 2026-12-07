<?php

use App\Http\Controllers\AccountController;
use App\Http\Controllers\Admin\AppointmentController as AdminAppointmentController;
use App\Http\Controllers\Admin\SearchController as AdminSearchController;
use App\Http\Controllers\Admin\AuditLogController as AdminAuditLogController;
use App\Http\Controllers\Admin\BarberController as AdminBarberController;
use App\Http\Controllers\Admin\CashController as AdminCashController;
use App\Http\Controllers\Admin\BarberBlockController as AdminBarberBlockController;
use App\Http\Controllers\Admin\ClientController as AdminClientController;
use App\Http\Controllers\Admin\ClosureController as AdminClosureController;
use App\Http\Controllers\Admin\CouponController as AdminCouponController;
use App\Http\Controllers\Admin\DashboardController as AdminDashboardController;
use App\Http\Controllers\Admin\GalleryController as AdminGalleryController;
use App\Http\Controllers\Admin\InventoryMovementController as AdminInventoryMovementController;
use App\Http\Controllers\Admin\InsightsController as AdminInsightsController;
use App\Http\Controllers\Admin\NotificationLogController as AdminNotificationLogController;
use App\Http\Controllers\Admin\OrderController as AdminOrderController;
use App\Http\Controllers\Admin\ProductController as AdminProductController;
use App\Http\Controllers\Admin\PurchaseController as AdminPurchaseController;
use App\Http\Controllers\Admin\SaleController as AdminSaleController;
use App\Http\Controllers\Admin\ReportController as AdminReportController;
use App\Http\Controllers\Admin\RedemptionController as AdminRedemptionController;
use App\Http\Controllers\Admin\RewardController as AdminRewardController;
use App\Http\Controllers\Admin\ServiceCategoryController as AdminServiceCategoryController;
use App\Http\Controllers\Admin\ServiceController as AdminServiceController;
use App\Http\Controllers\Admin\SettingsController as AdminSettingsController;
use App\Http\Controllers\Admin\UserController as AdminUserController;
use App\Http\Controllers\Admin\UploadController as AdminUploadController;
use App\Http\Controllers\AppointmentController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BarberController;
use App\Http\Controllers\CatalogController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\RecurrenteWebhookController;
use App\Http\Controllers\GiftCardController;
use App\Http\Controllers\Admin\PackageController as AdminPackageController;
use App\Http\Controllers\ReviewController;
use App\Http\Controllers\Admin\ReviewController as AdminReviewController;
use App\Http\Controllers\WaitlistController;
use App\Http\Controllers\Admin\WaitlistController as AdminWaitlistController;
use App\Http\Controllers\Admin\WhatsAppController as AdminWhatsAppController;
use App\Http\Controllers\Admin\MessageTemplateController as AdminMessageTemplateController;
use App\Http\Controllers\Admin\NotificationRuleController as AdminNotificationRuleController;
use App\Http\Controllers\WhatsAppEventsController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API pública
|--------------------------------------------------------------------------
*/

Route::get('/settings', [CatalogController::class, 'settings']);
Route::get('/gallery', [CatalogController::class, 'gallery']);
Route::get('/services', [CatalogController::class, 'services']);
Route::get('/barbers', [CatalogController::class, 'barbers']);
Route::get('/products', [CatalogController::class, 'products']);
Route::get('/rewards', [CatalogController::class, 'rewards']);

Route::get('/barbers/{barber:slug}/availability', [CatalogController::class, 'availability']);
Route::get('/barbers/{barber:slug}/calendar', [CatalogController::class, 'calendar']);

Route::post('/appointments', [AppointmentController::class, 'store'])->middleware('throttle:30,1');
Route::get('/appointments/manage/{token}', [AppointmentController::class, 'manage'])->where('token', '[A-Za-z0-9]{40}')->middleware('throttle:30,1');
Route::delete('/appointments/manage/{token}', [AppointmentController::class, 'cancelByToken'])->where('token', '[A-Za-z0-9]{40}')->middleware('throttle:10,1');
Route::get('/appointments/manage/{token}/calendar.ics', [AppointmentController::class, 'ics'])->where('token', '[A-Za-z0-9]{40}');
Route::get('/appointments/{code}', [AppointmentController::class, 'show']);
Route::post('/waitlist', [WaitlistController::class, 'store'])->middleware('throttle:10,1');

Route::get('/gift-cards/{code}', [GiftCardController::class, 'show'])->middleware('throttle:10,1');
Route::post('/webhooks/recurrente', RecurrenteWebhookController::class)->middleware('throttle:120,1');
// Avisos del servicio interno de WhatsApp (red de Docker, con token).
Route::post('/whatsapp/events', WhatsAppEventsController::class)->middleware('throttle:600,1');
// Foto de portada de los avisos por WhatsApp (para verla en el panel; es una foto del local, no datos).
Route::get('/notification-cover', [AdminMessageTemplateController::class, 'cover'])->middleware('throttle:60,1');

Route::get('/reviews', [ReviewController::class, 'index']);
Route::get('/reviews/{token}', [ReviewController::class, 'show'])->where('token', '[A-Za-z0-9]{40}')->middleware('throttle:30,1');
Route::post('/reviews/{token}', [ReviewController::class, 'submit'])->where('token', '[A-Za-z0-9]{40}')->middleware('throttle:10,1');

Route::post('/orders', [OrderController::class, 'store'])->middleware('throttle:20,1');
Route::get('/orders/{code}', [OrderController::class, 'show']);
Route::post('/coupons/validate', [OrderController::class, 'validateCoupon'])->middleware('throttle:30,1');

/*
|--------------------------------------------------------------------------
| Autenticación
|--------------------------------------------------------------------------
*/

Route::post('/auth/register', [AuthController::class, 'register'])->middleware('throttle:login');
Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:login');
Route::post('/auth/google', [AuthController::class, 'google'])->middleware('throttle:login');
Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:login');
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:login');
Route::get('/auth/verify-email/{id}/{hash}', [AuthController::class, 'verifyEmail'])
    ->whereNumber('id')
    ->middleware('throttle:login')
    ->name('verification.verify');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/auth/email/resend', [AuthController::class, 'resendVerification'])->middleware('throttle:3,1');

    Route::get('/account', [AccountController::class, 'show']);
    Route::post('/account/redeem', [AccountController::class, 'redeem']);
    Route::patch('/account/preferences', [AccountController::class, 'updatePreferences']);
    Route::put('/account/appointments/{code}', [AccountController::class, 'reschedule']);
    Route::delete('/account/appointments/{code}', [AccountController::class, 'cancel']);
    Route::delete('/account/orders/{code}', [AccountController::class, 'cancelOrder']);

    Route::middleware('permission:barber.panel')->prefix('barber')->group(function () {
        Route::get('/agenda', [BarberController::class, 'agenda']);
        Route::post('/checkin', [BarberController::class, 'checkin']);
        Route::post('/redeem', [BarberController::class, 'redeem']);
        Route::get('/appointments/{code}', [BarberController::class, 'lookup'])->where('code', '[A-Za-z0-9-]{1,20}');
        Route::post('/appointments/{code}/extras', [BarberController::class, 'addExtras'])->where('code', '[A-Za-z0-9-]{1,20}');
        Route::get('/clients/{code}', [BarberController::class, 'client'])->where('code', '[A-Za-z0-9-]{1,20}');
        Route::post('/walk-in', [BarberController::class, 'walkIn']);
    });

    Route::middleware('role:admin,receptionist')->prefix('admin')->group(function () {
        // Buscador global: cada grupo de resultados respeta el permiso de su pestaña.
        Route::get('/search', AdminSearchController::class)->middleware('throttle:90,1');

        Route::middleware('permission:dashboard.view')->group(function () {
            Route::get('/dashboard', [AdminDashboardController::class, 'show']);
        });

        Route::middleware('permission:appointments.manage')->group(function () {
            Route::get('/appointments', [AdminAppointmentController::class, 'index']);
            Route::get('/appointments/{appointment}', [AdminAppointmentController::class, 'show']);
            Route::put('/appointments/{appointment}', [AdminAppointmentController::class, 'update']);
            Route::patch('/appointments/{appointment}', [AdminAppointmentController::class, 'update']);
        });

        Route::middleware('permission:clients.view')->group(function () {
            Route::get('/clients', [AdminClientController::class, 'index']);
            Route::get('/clients/{client}', [AdminClientController::class, 'show']);
        });

        Route::middleware('permission:reports.view')->group(function () {
            Route::get('/reports/summary', [AdminReportController::class, 'summary']);
            Route::get('/reports/appointments', [AdminReportController::class, 'appointments']);
            Route::get('/reports/orders', [AdminReportController::class, 'orders']);
        });

        Route::middleware('permission:audit.view')->group(function () {
            Route::get('/audit-logs', [AdminAuditLogController::class, 'index']);
        });

        Route::middleware('permission:reports.view,audit.view')->group(function () {
            Route::get('/notification-logs', [AdminNotificationLogController::class, 'index']);
            Route::post('/notification-logs/{notificationLog}/send', [AdminNotificationLogController::class, 'send']);
            Route::post('/notification-logs/send-pending', [AdminNotificationLogController::class, 'sendPending']);
        });

        Route::middleware('permission:settings.manage')->group(function () {
            Route::get('/settings', [AdminSettingsController::class, 'show']);
            Route::put('/settings', [AdminSettingsController::class, 'update']);
            Route::get('/whatsapp', [AdminWhatsAppController::class, 'show']);
            Route::post('/whatsapp/logout', [AdminWhatsAppController::class, 'logout']);
            Route::get('/notification-templates', [AdminMessageTemplateController::class, 'show']);
            Route::put('/notification-templates', [AdminMessageTemplateController::class, 'update']);
            Route::get('/notification-rules', [AdminNotificationRuleController::class, 'show']);
            Route::put('/notification-rules', [AdminNotificationRuleController::class, 'update']);
        });
        Route::middleware('permission:settings.manage,catalog.manage')->group(function () {
            Route::post('/uploads', [AdminUploadController::class, 'store']);
        });

        Route::middleware('permission:catalog.manage')->group(function () {
            Route::get('/services', [AdminServiceController::class, 'index']);
            Route::post('/services', [AdminServiceController::class, 'store']);
            Route::put('/services/{service}', [AdminServiceController::class, 'update']);
            Route::delete('/services/{service}', [AdminServiceController::class, 'destroy']);

            Route::get('/service-categories', [AdminServiceCategoryController::class, 'index']);
            Route::post('/service-categories', [AdminServiceCategoryController::class, 'store']);
            Route::put('/service-categories/{category}', [AdminServiceCategoryController::class, 'update']);
            Route::delete('/service-categories/{category}', [AdminServiceCategoryController::class, 'destroy']);

            Route::get('/barbers', [AdminBarberController::class, 'index']);
            Route::post('/barbers', [AdminBarberController::class, 'store']);
            Route::put('/barbers/{barber}', [AdminBarberController::class, 'update']);
            Route::delete('/barbers/{barber}', [AdminBarberController::class, 'destroy']);

            Route::get('/products', [AdminProductController::class, 'index']);
            Route::post('/products', [AdminProductController::class, 'store']);
            Route::put('/products/{product}', [AdminProductController::class, 'update']);
            Route::delete('/products/{product}', [AdminProductController::class, 'destroy']);
            Route::post('/products/{product}/restore', [AdminProductController::class, 'restore']);
            Route::put('/shop', [AdminProductController::class, 'updateShop']);
            Route::get('/purchases', [AdminPurchaseController::class, 'index']);
            Route::post('/purchases', [AdminPurchaseController::class, 'store']);
            Route::get('/purchases/{purchase}/document', [AdminPurchaseController::class, 'document']);
            Route::get('/sales', [AdminSaleController::class, 'index']);

            Route::get('/gallery', [AdminGalleryController::class, 'index']);
            Route::post('/gallery', [AdminGalleryController::class, 'store']);
            Route::put('/gallery/{gallery}', [AdminGalleryController::class, 'update']);
            Route::delete('/gallery/{gallery}', [AdminGalleryController::class, 'destroy']);

            Route::get('/packages', [AdminPackageController::class, 'index']);
            Route::post('/packages', [AdminPackageController::class, 'store']);
            Route::put('/packages/{package}', [AdminPackageController::class, 'update']);

            Route::get('/reviews', [AdminReviewController::class, 'index']);
            Route::patch('/reviews/{review}', [AdminReviewController::class, 'update']);

            Route::get('/rewards', [AdminRewardController::class, 'index']);
            Route::post('/rewards', [AdminRewardController::class, 'store']);
            Route::put('/rewards/{reward}', [AdminRewardController::class, 'update']);
            Route::delete('/rewards/{reward}', [AdminRewardController::class, 'destroy']);
            Route::get('/redemptions', [AdminRedemptionController::class, 'index']);
        });

        Route::middleware('permission:appointments.manage,catalog.manage')->group(function () {
            Route::get('/closures', [AdminClosureController::class, 'index']);
            Route::post('/closures', [AdminClosureController::class, 'store']);
            Route::delete('/closures/{closure}', [AdminClosureController::class, 'destroy']);
            Route::get('/waitlist', [AdminWaitlistController::class, 'index']);
            Route::delete('/waitlist/{entry}', [AdminWaitlistController::class, 'destroy']);
            Route::get('/barber-blocks', [AdminBarberBlockController::class, 'index']);
            Route::post('/barber-blocks', [AdminBarberBlockController::class, 'store']);
            Route::delete('/barber-blocks/{block}', [AdminBarberBlockController::class, 'destroy']);
        });

        Route::middleware('permission:orders.manage')->group(function () {
            Route::get('/orders', [AdminOrderController::class, 'index']);
            Route::patch('/orders/{order}/status', [AdminOrderController::class, 'updateStatus']);
        });

        Route::middleware('permission:catalog.manage,inventory.manage')->group(function () {
            Route::get('/inventory-movements', [AdminInventoryMovementController::class, 'index']);
        });

        Route::middleware('permission:coupons.manage')->group(function () {
            Route::get('/coupons', [AdminCouponController::class, 'index']);
            Route::post('/coupons', [AdminCouponController::class, 'store']);
            Route::put('/coupons/{coupon}', [AdminCouponController::class, 'update']);
            Route::delete('/coupons/{coupon}', [AdminCouponController::class, 'destroy']);
        });

        Route::middleware('permission:cash.manage')->group(function () {
            Route::get('/cash', [AdminCashController::class, 'show']);
            Route::post('/cash/close', [AdminCashController::class, 'close']);
            Route::put('/appointments/{appointment}/payment', [AdminCashController::class, 'pay']);
            Route::get('/customer-packages', [AdminPackageController::class, 'customerPackages']);
            Route::post('/customer-packages', [AdminPackageController::class, 'sell']);
            Route::get('/gift-cards', [AdminPackageController::class, 'giftCards']);
            Route::post('/gift-cards', [AdminPackageController::class, 'sellGiftCard']);
            // Los paquetes activos también se listan acá para poder venderlos sin catalog.manage.
            Route::get('/packages/for-sale', [AdminPackageController::class, 'index']);
        });

        Route::middleware('permission:cash.manage,reports.view')->group(function () {
            Route::get('/reports/commissions', [AdminCashController::class, 'commissions']);
        });

        Route::middleware('permission:reports.view')->group(function () {
            Route::get('/reports/clients', [AdminInsightsController::class, 'clients']);
        });

        Route::middleware('permission:campaigns.manage')->group(function () {
            Route::get('/campaigns', [AdminInsightsController::class, 'index']);
            Route::post('/campaigns/preview', [AdminInsightsController::class, 'preview']);
            Route::post('/campaigns', [AdminInsightsController::class, 'send']);
        });

        Route::middleware('permission:users.manage')->group(function () {
            Route::get('/users', [AdminUserController::class, 'index']);
            Route::put('/users/{user}', [AdminUserController::class, 'update']);
            Route::get('/permissions', [AdminUserController::class, 'permissions']);
            Route::put('/permissions/roles', [AdminUserController::class, 'updateRolePermissions']);
            Route::put('/users/{user}/overrides', [AdminUserController::class, 'updateOverrides']);
            Route::put('/users/{user}/barber', [AdminUserController::class, 'updateBarber']);
        });
    });
});
