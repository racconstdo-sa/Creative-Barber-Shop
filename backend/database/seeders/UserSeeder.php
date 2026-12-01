<?php

namespace Database\Seeders;

use App\Models\Barber;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        $password = Hash::make('CreativeBarber2026!');
        $diego = Barber::where('slug', 'diego-marroquin')->first();
        $sofia = Barber::where('slug', 'sofia-aguilar')->first();

        User::updateOrCreate(['email' => 'admin@creativebarbershop.test'], [
            'name' => 'Admin Creative Barber Shop',
            'phone' => '+502 5555 0001',
            'role' => User::ROLE_ADMIN,
            'password' => $password,
        ])->forceFill(['email_verified_at' => now()])->save();

        User::updateOrCreate(['email' => 'diego@creativebarbershop.test'], [
            'name' => 'Diego Marroquín',
            'phone' => '+502 5555 0002',
            'role' => User::ROLE_BARBER,
            'barber_id' => $diego?->id,
            'password' => $password,
        ])->forceFill(['email_verified_at' => now()])->save();

        User::updateOrCreate(['email' => 'sofia@creativebarbershop.test'], [
            'name' => 'Sofía Aguilar',
            'phone' => '+502 5555 0003',
            'role' => User::ROLE_BARBER,
            'barber_id' => $sofia?->id,
            'password' => $password,
        ])->forceFill(['email_verified_at' => now()])->save();

        User::updateOrCreate(['email' => 'cliente@creativebarbershop.test'], [
            'name' => 'Cliente Demo',
            'phone' => '+502 5555 0004',
            'role' => User::ROLE_CLIENT,
            'password' => $password,
        ])->forceFill(['email_verified_at' => now()])->save();
    }
}
