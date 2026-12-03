<?php

namespace App\Support;

/**
 * Teléfonos de Guatemala: siempre +502 y 8 dígitos.
 * Se guardan como "+502 5555 0004" para que se vean igual en todo el sistema.
 */
class Phone
{
    public const PREFIX = '+502';

    /** Los 8 dígitos locales, o null si el número no es de Guatemala. */
    public static function local(?string $phone): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if (strlen($digits) === 11 && str_starts_with($digits, '502')) {
            $digits = substr($digits, 3);
        }

        return strlen($digits) === 8 ? $digits : null;
    }

    public static function isValid(?string $phone): bool
    {
        return self::local($phone) !== null;
    }

    /** "+502 5555 0004"; vacío → null; si no se puede leer, se deja como vino. */
    public static function format(?string $phone): ?string
    {
        if ($phone === null || trim($phone) === '') {
            return null;
        }
        $local = self::local($phone);

        return $local === null ? trim($phone) : self::PREFIX.' '.substr($local, 0, 4).' '.substr($local, 4);
    }

    /** "+50255550004", para enlaces tel:. */
    public static function raw(?string $phone): ?string
    {
        $local = self::local($phone);

        return $local === null ? null : self::PREFIX.$local;
    }
}
