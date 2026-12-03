// Admin · Premios › Canjes: quién canjeó qué, cuándo se entregó y qué barbero lo aplicó.
import { useEffect, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatClock, formatDate, formatDateTime, todayISO } from '../../lib/format'
import type { AdminBarber, RedemptionFilters, RedemptionsPage, StaffRedemption } from '../../types'
import { Card, EmptyState, Field, LoadingRows, Select, Tag } from './ui'
import { formatPhone } from '../../lib/phone'

const statusLabels: Record<StaffRedemption['status'], string> = {
  pending: 'Pendiente',
  used: 'Entregado',
  expired: 'Vencido',
  cancelled: 'Cancelado',
}

/** Primer día del mes actual: por defecto se ve el mes, no todo el historial. */
function monthStart(): string {
  return `${todayISO().slice(0, 8)}01`
}

export function RedemptionsPanel() {
  const { toast } = useToast()
  const [filters, setFilters] = useState<RedemptionFilters>({ date_from: monthStart(), date_to: todayISO(), status: '', barber_id: '', q: '' })
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<RedemptionsPage | null>(null)
  const [rows, setRows] = useState<StaffRedemption[]>([])
  const [loading, setLoading] = useState(true)
  const [barbers, setBarbers] = useState<AdminBarber[]>([])

  useEffect(() => {
    api.admin.barbers().then((res) => setBarbers(res.data)).catch(() => setBarbers([]))
  }, [])

  // La búsqueda por texto espera a que se deje de escribir.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.q === search ? current : { ...current, q: search }))
    }, 350)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [filters])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api.admin
      .redemptions({ ...filters, page })
      .then((res) => {
        if (cancelled) return
        setResult(res)
        setRows((current) => (page === 1 ? res.data : [...current, ...res.data]))
      })
      .catch((cause) => {
        if (!cancelled) toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los canjes.', 'error')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [filters, page, toast])

  const set = (patch: Partial<RedemptionFilters>) => setFilters((current) => ({ ...current, ...patch }))
  const summary = result?.summary
  const hasMore = result ? result.meta.current_page < result.meta.last_page : false

  return (
    <Card title="Canjes" description="Premios canjeados con puntos. Un canje entregado muestra cuándo y qué barbero lo aplicó.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Desde" type="date" value={filters.date_from ?? ''} onChange={(value) => set({ date_from: value })} />
        <Field label="Hasta" type="date" value={filters.date_to ?? ''} onChange={(value) => set({ date_to: value })} />
        <Select
          label="Estado"
          value={filters.status ?? ''}
          onChange={(value) => set({ status: value as RedemptionFilters['status'] })}
          options={[['', 'Todos'], ['used', 'Entregados'], ['pending', 'Pendientes'], ['expired', 'Vencidos']]}
        />
        <Select
          label="Barbero"
          value={String(filters.barber_id ?? '')}
          onChange={(value) => set({ barber_id: value ? Number(value) : '' })}
          options={[['', 'Todos'], ...barbers.map((b) => [String(b.id), b.name] as [string, string])]}
        />
        <Field label="Buscar" value={search} onChange={setSearch} placeholder="Cliente, premio o código" />
      </div>
      <div className="mt-2 flex flex-wrap gap-4 font-mono text-[10px] uppercase tracking-[0.14em]">
        <button type="button" className="text-brass underline underline-offset-4" onClick={() => set({ date_from: todayISO(), date_to: todayISO() })}>
          Hoy
        </button>
        <button type="button" className="text-brass underline underline-offset-4" onClick={() => set({ date_from: monthStart(), date_to: todayISO() })}>
          Este mes
        </button>
        <button
          type="button"
          className="text-bone/50 underline underline-offset-4"
          onClick={() => {
            setSearch('')
            setFilters({ date_from: '', date_to: '', status: '', barber_id: '', q: '' })
          }}
        >
          Ver todo
        </button>
      </div>

      {summary && (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Canjes', summary.redemptions],
            ['Entregados', summary.used],
            ['Pendientes', summary.pending],
            ['Puntos usados', summary.points],
          ].map(([label, value]) => (
            <div key={label} className="border border-bone/15 p-3">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{label}</p>
              <p className="mt-1 font-display text-xl font-extrabold">{value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4">
        {loading && rows.length === 0 ? (
          <LoadingRows />
        ) : rows.length === 0 ? (
          <EmptyState text="No hay canjes con esos filtros." />
        ) : (
          <div className="divide-y divide-bone/10 border-y border-bone/10">
            {rows.map((r) => (
              <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{r.reward_name ?? 'Premio'}</p>
                    <Tag tone={r.status === 'used' ? 'brass' : 'muted'}>{statusLabels[r.status] ?? r.status}</Tag>
                  </div>
                  <p className="mt-1 text-xs text-bone/55">
                    {r.customer_name ?? 'Cliente'}
                    {r.customer_phone ? ` · ${formatPhone(r.customer_phone)}` : ''}
                  </p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-bone/35">
                    {r.code} · {r.points_spent} pts
                    {r.status === 'used' && r.used_at
                      ? ` · entregado ${formatDateTime(r.used_at)} ${formatClock(r.used_at)} · ${r.barber_name ?? r.used_by_name ?? 'sin barbero registrado'}`
                      : r.created_at
                        ? ` · canjeado ${formatDateTime(r.created_at)}${r.status === 'pending' && r.expires_at ? ` · vence ${formatDate(r.expires_at)}` : ''}`
                        : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
        {hasMore && (
          <button
            type="button"
            disabled={loading}
            onClick={() => setPage((current) => current + 1)}
            className="mt-3 w-full border border-bone/20 px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-bone/60 hover:border-bone hover:text-bone disabled:opacity-50"
          >
            {loading ? 'Cargando…' : `Ver más (${rows.length} de ${result?.meta.total})`}
          </button>
        )}
      </div>
    </Card>
  )
}
