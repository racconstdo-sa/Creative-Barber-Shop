<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

/**
 * Crea (o promueve) la cuenta de administración. Pensado para el primer arranque
 * de una base real, que ya no trae cuentas de demostración.
 *
 *   php artisan app:create-admin                       (pregunta los datos)
 *   php artisan app:create-admin --email=… --name=… --password=…
 */
class CreateAdmin extends Command
{
    protected $signature = 'app:create-admin
        {--email= : Correo de la cuenta}
        {--name= : Nombre visible}
        {--password= : Contraseña (mínimo 10 caracteres). Si falta, se pregunta.}
        {--if-none : No hace nada si ya existe al menos un admin (para scripts de arranque)}';

    protected $description = 'Crea la cuenta de administración (o le da rol admin a una cuenta existente).';

    public function handle(): int
    {
        if ($this->option('if-none') && User::where('role', User::ROLE_ADMIN)->exists()) {
            $this->info('Ya hay una cuenta de administración; no se creó otra.');

            return self::SUCCESS;
        }

        $interactive = $this->input->isInteractive();
        $email = strtolower(trim((string) ($this->option('email') ?: ($interactive ? $this->ask('Correo') : ''))));
        $existing = $email !== '' ? User::where('email', $email)->first() : null;
        $name = trim((string) ($this->option('name') ?: ($existing?->name ?? ($interactive ? $this->ask('Nombre', 'Administración') : 'Administración'))));
        $password = (string) ($this->option('password') ?: ($interactive ? $this->secret('Contraseña (mínimo 10 caracteres)') : ''));

        $validator = Validator::make(compact('email', 'name', 'password'), [
            'email' => ['required', 'email', 'max:190'],
            'name' => ['required', 'string', 'max:120'],
            'password' => ['required', 'string', 'min:10'],
        ], [
            'password.min' => 'La contraseña tiene que tener al menos 10 caracteres.',
        ]);

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        $user = $existing ?? new User(['email' => $email]);
        $user->fill(['name' => $name, 'password' => $password]);
        $user->forceFill(['role' => User::ROLE_ADMIN]);
        if (! $user->hasVerifiedEmail()) {
            $user->forceFill(['email_verified_at' => now()]);
        }
        $user->save();
        // Cierra sesiones viejas: la contraseña pudo haber cambiado.
        $user->tokens()->delete();

        $this->info(($existing ? 'Cuenta actualizada' : 'Cuenta creada')." como admin: {$user->email}");

        return self::SUCCESS;
    }
}
