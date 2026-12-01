<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Puntos de fidelidad
    |--------------------------------------------------------------------------
    |
    | El cliente gana 1 punto por cada quetzal gastado en servicios. Los
    | puntos se acreditan cuando el barbero valida el QR del turno.
    |
    */

    'points_per_quetzal' => (int) env('LOYALTY_POINTS_PER_QUETZAL', 1),

    // Vigencia de un canje (días) antes de vencer.
    'redemption_ttl_days' => (int) env('LOYALTY_REDEMPTION_TTL_DAYS', 30),

    // Minutos de granularidad de la agenda.
    'slot_minutes' => 30,

    // Estados que bloquean un horario.
    'blocking_statuses' => ['pending', 'confirmed'],

];
