<?php

/*
 * Subida de imágenes: se achican, se convierten y se guardan una sola vez por contenido,
 * para no gastar espacio del servidor ni de las copias de seguridad.
 */
return [
    // Lado mayor máximo de una foto (px). 1920 alcanza para portadas a pantalla completa.
    'max_side' => (int) env('UPLOADS_MAX_SIDE', 1920),

    // Calidad de WebP/JPEG (0–100). 82 no se distingue a simple vista y pesa mucho menos.
    'quality' => (int) env('UPLOADS_QUALITY', 82),

    // Archivo máximo que se acepta antes de achicarlo (KB). Lo que se guarda pesa mucho menos.
    'max_kb' => (int) env('UPLOADS_MAX_KB', 8192),

    // Horas que se espera antes de borrar una imagen que nadie usa (una recién subida todavía
    // puede estar en un formulario sin guardar).
    'orphan_grace_hours' => (int) env('UPLOADS_ORPHAN_GRACE_HOURS', 48),
];
