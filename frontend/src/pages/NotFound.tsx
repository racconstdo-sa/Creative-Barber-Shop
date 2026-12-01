import { Link } from 'react-router-dom'

export function NotFound() {
  return (
    <section className="flex min-h-[80vh] items-center bg-ink py-24 text-bone">
      <div className="container-x">
        <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-brass">Error 404</p>
        <h1 className="mt-5 font-display text-[clamp(4rem,14vw,11rem)] font-extrabold leading-none tracking-tightest">
          404
        </h1>
        <p className="mt-6 max-w-md font-display text-xl text-bone/60">
          Esta página se fue a cortar. Volvamos a la silla.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/" className="btn-brass">
            Ir al inicio
          </Link>
          <Link to="/reservar" className="btn-outline-light">
            Reservar cita
          </Link>
        </div>
      </div>
    </section>
  )
}
