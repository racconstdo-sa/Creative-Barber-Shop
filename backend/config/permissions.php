<?php

return [
    'all' => [
        'dashboard.view' => 'Ver resumen',
        'appointments.manage' => 'Gestionar citas y bloqueos',
        'clients.view' => 'Ver clientes',
        'orders.manage' => 'Gestionar pedidos',
        'reports.view' => 'Ver reportes y notificaciones',
        'audit.view' => 'Ver bitácora',
        'catalog.manage' => 'Gestionar catálogo/equipo/galería/premios',
        'settings.manage' => 'Gestionar configuración y contenido',
        'users.manage' => 'Gestionar usuarios y permisos',
        'inventory.manage' => 'Gestionar inventario avanzado',
        'coupons.manage' => 'Gestionar cupones/promos',
        'cash.manage' => 'Caja: cobros, cierres y comisiones',
        'campaigns.manage' => 'Enviar campañas a clientes',
        'barber.panel' => 'Usar panel de barbero',
    ],
    'roles' => [
        'admin' => ['*'],
        'receptionist' => [
            'dashboard.view',
            'appointments.manage',
            'clients.view',
            'orders.manage',
            'reports.view',
            'barber.panel',
            'cash.manage',
        ],
        'barber' => [
            'barber.panel',
        ],
        'client' => [],
    ],
];
