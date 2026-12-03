<?php

namespace App\Http\Controllers;

use App\Rules\GuatemalaPhone;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:30', new GuatemalaPhone],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'phone' => $data['phone'] ?? null,
            'password' => $data['password'],
            'role' => User::ROLE_CLIENT,
        ]);

        $this->sendVerification($user);

        $token = $user->createToken('web')->plainTextToken;

        return response()->json([
            'user' => $user->toPublicArray(),
            'token' => $token,
        ], 201);
    }

    public function login(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => 'Correo o contraseña incorrectos.',
            ]);
        }

        $user->tokens()->where('name', 'web')->delete();

        return response()->json([
            'user' => $user->toPublicArray(),
            'token' => $user->createToken('web')->plainTextToken,
        ]);
    }

    public function me(Request $request)
    {
        return response()->json([
            'user' => $request->user()->toPublicArray(),
            'balance' => $request->user()->pointsBalance(),
        ]);
    }

    public function google(Request $request)
    {
        $data = $request->validate([
            'credential' => ['required', 'string'],
        ]);

        $clientId = (string) config('services.google.client_id');
        if ($clientId === '') {
            return response()->json(['message' => 'El inicio de sesión con Google no está configurado.'], 503);
        }

        try {
            $response = Http::timeout(8)->acceptJson()->get('https://oauth2.googleapis.com/tokeninfo', [
                'id_token' => $data['credential'],
            ]);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'No pudimos verificar tu cuenta de Google. Intentá de nuevo.'], 503);
        }

        if (! $response->ok()) {
            throw ValidationException::withMessages(['credential' => 'La credencial de Google no es válida.']);
        }

        $payload = $response->json();
        $aud = (string) ($payload['aud'] ?? '');
        $email = strtolower(trim((string) ($payload['email'] ?? '')));
        $emailVerified = filter_var($payload['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN);
        $googleId = (string) ($payload['sub'] ?? '');
        $name = trim((string) ($payload['name'] ?? ''));

        if ($aud !== $clientId || $googleId === '' || $email === '' || ! $emailVerified) {
            throw ValidationException::withMessages(['credential' => 'No pudimos validar tu cuenta de Google.']);
        }

        $user = User::where('google_id', $googleId)->first();
        if (! $user) {
            $user = User::where('email', $email)->first();
        }

        if ($user) {
            $updates = [];
            if (! $user->google_id && ! $user->hasVerifiedEmail()) {
                // Nadie había probado que este correo era suyo: quien registró la cuenta
                // pudo no ser el dueño del correo. Se invalida esa contraseña y sus
                // sesiones antes de entregarle la cuenta al dueño verificado por Google.
                $updates['password'] = Hash::make(Str::random(40));
                $user->tokens()->delete();
            }
            if (! $user->google_id) $updates['google_id'] = $googleId;
            // Google ya verificó que el correo es de esta persona.
            if (! $user->hasVerifiedEmail()) $user->markEmailAsVerified();
            if ($name !== '' && $user->name !== $name && trim((string) $user->name) === '') $updates['name'] = $name;
            if ($updates) $user->update($updates);
        } else {
            $user = User::create([
                'name' => $name !== '' ? $name : explode('@', $email)[0],
                'email' => $email,
                'phone' => null,
                'password' => Hash::make(Str::random(40)),
                'role' => User::ROLE_CLIENT,
                'google_id' => $googleId,
            ]);
            $user->markEmailAsVerified();
        }

        $user->tokens()->where('name', 'web')->delete();

        return response()->json([
            'user' => $user->toPublicArray(),
            'token' => $user->createToken('web')->plainTextToken,
        ]);
    }

    /**
     * Enlace firmado del correo de verificación. Se abre desde el navegador,
     * así que siempre redirige al sitio con el resultado en la URL.
     */
    public function verifyEmail(Request $request, int $id, string $hash)
    {
        $target = rtrim((string) config('app.frontend_url'), '/').'/cuenta?verificado=';

        if (! $request->hasValidSignature()) {
            return redirect()->away($target.'vencido');
        }

        $user = User::find($id);
        if (! $user || ! hash_equals(sha1($user->getEmailForVerification()), $hash)) {
            return redirect()->away($target.'invalido');
        }

        if (! $user->hasVerifiedEmail()) {
            $user->markEmailAsVerified();
        }

        return redirect()->away($target.'1');
    }

    public function resendVerification(Request $request)
    {
        $user = $request->user();

        if ($user->hasVerifiedEmail()) {
            return response()->json(['message' => 'Tu correo ya está verificado.']);
        }

        $this->sendVerification($user);

        return response()->json(['message' => 'Te enviamos un nuevo enlace de verificación a '.$user->email.'.']);
    }

    private function sendVerification(User $user): void
    {
        try {
            $user->sendEmailVerificationNotification();
        } catch (\Throwable $e) {
            // Un fallo del correo no debe impedir crear la cuenta; se puede reenviar desde Mi cuenta.
            report($e);
        }
    }

    public function forgotPassword(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:190'],
        ]);

        // La respuesta es siempre la misma para no revelar qué correos tienen cuenta.
        Password::sendResetLink(['email' => trim($data['email'])]);

        return response()->json([
            'message' => 'Si ese correo tiene una cuenta, te enviamos un enlace para crear una contraseña nueva.',
        ]);
    }

    public function resetPassword(Request $request)
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email', 'max:190'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $status = Password::reset(
            [
                'email' => trim($data['email']),
                'token' => $data['token'],
                'password' => $data['password'],
                'password_confirmation' => $request->input('password_confirmation'),
            ],
            function (User $user, string $password) {
                $user->forceFill([
                    'password' => $password,
                    'remember_token' => Str::random(60),
                ])->save();

                // Cierra las sesiones abiertas con la contraseña anterior.
                $user->tokens()->delete();
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages([
                'email' => 'El enlace no es válido o ya venció. Pedí uno nuevo.',
            ]);
        }

        return response()->json([
            'message' => 'Listo, tu contraseña cambió. Ya podés entrar con la nueva.',
        ]);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'Sesión cerrada.']);
    }
}
