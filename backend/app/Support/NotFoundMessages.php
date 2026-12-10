<?php

namespace App\Support;

/** Qué decir cuando no existe el registro pedido, según el modelo. */
class NotFoundMessages
{
    private const MESSAGES = [
        'Order' => 'No encontramos ese pedido. Revisá el código.',
        'Appointment' => 'No encontramos esa cita. Revisá el enlace.',
        'Review' => 'No encontramos esa reseña. Revisá el enlace.',
        'Product' => 'Ese producto ya no está disponible.',
        'Service' => 'Ese servicio ya no está disponible.',
        'Barber' => 'No encontramos ese barbero.',
        'User' => 'No encontramos ese usuario.',
        'Reward' => 'Ese premio ya no está disponible.',
        'Redemption' => 'No encontramos ese canje.',
        'Coupon' => 'No encontramos ese cupón.',
        'GiftCard' => 'No encontramos esa tarjeta de regalo.',
        'Purchase' => 'No encontramos esa compra.',
        'NotificationLog' => 'No encontramos ese aviso.',
    ];

    public static function forModel(?string $model): string
    {
        return self::MESSAGES[class_basename((string) $model)] ?? 'No encontramos lo que buscabas.';
    }
}
