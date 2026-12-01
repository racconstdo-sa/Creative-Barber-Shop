<?php

namespace App\Http\Controllers;

use App\Models\GiftCard;

class GiftCardController extends Controller
{
    /** Consulta pública de saldo con el código (sin datos de quién la compró). */
    public function show(string $code)
    {
        $card = GiftCard::where('code', strtoupper(trim($code)))->firstOrFail();

        return response()->json(['gift_card' => $card->toPublicArray()]);
    }
}
