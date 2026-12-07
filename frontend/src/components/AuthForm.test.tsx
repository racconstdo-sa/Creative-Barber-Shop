import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthForm } from './AuthForm'

const auth = vi.hoisted(() => ({
  login: vi.fn(async () => {}),
  register: vi.fn(async () => {}),
  loginWithGoogle: vi.fn(async () => {}),
}))
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }))
const google = vi.hoisted(() => ({ signInWithGoogle: vi.fn(async () => 'id-token-de-google') }))
vi.mock('../lib/googleAuth', async (original) => ({ ...(await original<object>()), ...google }))

function renderForm(props: Parameters<typeof AuthForm>[0] = {}) {
  return render(
    <MemoryRouter>
      <AuthForm compact {...props} />
    </MemoryRouter>,
  )
}

describe('formulario de acceso', () => {
  it('entra con correo y contraseña, y la contraseña se puede mostrar', async () => {
    renderForm()
    expect(screen.getByRole('heading', { name: 'Hola de nuevo.' })).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Correo'), 'ana@example.com')
    const password = screen.getByLabelText('Contraseña')
    expect(password).toHaveAttribute('autocomplete', 'current-password')
    await userEvent.type(password, 'secreto123')

    await userEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(password).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(password).toHaveAttribute('type', 'password')

    await userEvent.click(screen.getByRole('button', { name: /^entrar$/i }))
    expect(auth.login).toHaveBeenCalledWith('ana@example.com', 'secreto123')
  })

  it('cambia a crear cuenta y a recuperar la contraseña', async () => {
    renderForm()

    await userEvent.click(screen.getByRole('tab', { name: 'Crear cuenta' }))
    expect(screen.getByRole('tab', { name: 'Crear cuenta' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'Creá tu cuenta.' })).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('autocomplete', 'new-password')

    await userEvent.click(screen.getByRole('tab', { name: 'Entrar' }))
    await userEvent.click(screen.getByRole('button', { name: '¿La olvidaste?' }))
    expect(screen.getByRole('heading', { name: 'Recuperá tu acceso.' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('para el equipo no ofrece crear cuenta', () => {
    renderForm({ allowRegister: false })

    expect(screen.queryByRole('tab', { name: 'Crear cuenta' })).not.toBeInTheDocument()
    expect(screen.getByText('Entrá con la cuenta que te dio administración.')).toBeInTheDocument()
  })

  it('con Google usa un botón propio, sin cuenta sugerida', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'cliente-123')
    renderForm()

    await userEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))

    expect(google.signInWithGoogle).toHaveBeenCalledWith('cliente-123')
    expect(auth.loginWithGoogle).toHaveBeenCalledWith('id-token-de-google')
    vi.unstubAllEnvs()
  })
})
