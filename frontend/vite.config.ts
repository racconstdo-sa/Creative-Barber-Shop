/// <reference types="vitest/config" />
import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// HTTPS en desarrollo (opcional): si existen .certs/dev.key y .certs/dev.crt, el servidor abre con
// https. Hace falta para probar la cámara (escáner QR) desde el celular, porque los navegadores solo
// la habilitan en https. Ver README › Probar desde el celular.
const certs = { key: '.certs/dev.key', cert: '.certs/dev.crt' }
const https = existsSync(certs.key) && existsSync(certs.cert)
  ? { key: readFileSync(certs.key), cert: readFileSync(certs.cert) }
  : undefined

// Con VITE_API_URL=/api el navegador le pide la API a este mismo servidor y acá se reenvía a Laravel:
// un solo origen (sin CORS ni contenido mixto http/https).
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://api:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // <IP>.nip.io apunta a la IP local con un nombre de dominio: WhatsApp no vuelve enlace una IP pelada.
    allowedHosts: ['.nip.io'],
    https,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/storage': { target: apiTarget, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
