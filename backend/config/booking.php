<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Políticas de reservas
    |--------------------------------------------------------------------------
    |
    | Estos valores se exponen al frontend desde GET /api/settings para que
    | el sitio nunca prometa una política distinta de la que aplica la API.
    |
    */

    // Horas mínimas de anticipación para cancelar o reprogramar sin costo.
    'cancel_hours_before' => (int) env('BOOKING_CANCEL_HOURS_BEFORE', 2),

    // Minutos mínimos de anticipación para reservar el mismo día.
    'same_day_lead_minutes' => (int) env('BOOKING_SAME_DAY_LEAD_MINUTES', 20),

];
