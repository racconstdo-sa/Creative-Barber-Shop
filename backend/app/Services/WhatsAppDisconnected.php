<?php

namespace App\Services;

use RuntimeException;

/** El servicio de WhatsApp está caído o el número no está vinculado (falta escanear el QR). */
class WhatsAppDisconnected extends RuntimeException
{
}
