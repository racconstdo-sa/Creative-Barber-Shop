// Admin · Feriados y cierres del local: ese día no se ofrecen turnos con ningún barbero.
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { TrashIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatLongDate } from '../../lib/format'
import { Card, EmptyState, Field } from './ui'

export function ClosuresPanel() {
  const { toast } = useToast()
  const [items, setItems] = useState<{ id: number; date: string; reason: string | null }[]>([])
  const [date, setDate] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setItems((await api.admin.closures()).data)
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los cierres.', 'error')
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const add = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const res = await api.admin.createClosure({ date, reason: reason || undefined })
      toast(res.message, res.booked_appointments ? 'info' : 'success')
      setDate('')
      setReason('')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el cierre.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: number) => {
    try {
      toast((await api.admin.deleteClosure(id)).message, 'info')
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos quitar el cierre.', 'error')
    }
  }

  return (
    <Card title="Feriados y cierres" description="Días en que cierra todo el local. No se ofrecen turnos con ningún barbero ni lista de espera. Los turnos ya reservados ese día no se cancelan solos.">
      <form onSubmit={add} className="grid items-end gap-3 sm:grid-cols-[180px_1fr_auto]">
        <Field label="Fecha" type="date" value={date} onChange={setDate} required />
        <Field label="Motivo (opcional)" value={reason} onChange={setReason} placeholder="Feriado, capacitación…" />
        <button type="submit" disabled={busy || !date} className="btn-brass disabled:opacity-40">Cerrar ese día</button>
      </form>
      <div className="mt-4">
        {items.length === 0 ? (
          <EmptyState text="No hay cierres cargados." />
        ) : (
          <div className="divide-y divide-bone/10 border-y border-bone/10">
            {items.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  {formatLongDate(c.date)}
                  {c.reason ? <span className="text-bone/45"> · {c.reason}</span> : null}
                </span>
                <button type="button" onClick={() => void remove(c.id)} className="p-1.5 text-bone/40 hover:text-red-300" aria-label="Quitar cierre">
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}
