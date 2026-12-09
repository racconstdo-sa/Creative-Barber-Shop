// Admin · Campañas: mensajes a un grupo de clientes (con cuenta y sin baja de promociones).
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import { formatDateTime } from '../../lib/format'
import type { AdminBarber, AdminCampaign, CampaignSegment } from '../../types'
import { Card, EmptyState, Field, SectionHeader, Select, TextArea } from './ui'

const segmentLabels: Record<CampaignSegment['type'], string> = {
  inactive: 'No vienen hace X días',
  birthday_month: 'Cumplen años este mes',
  barber: 'Clientes de un barbero',
  all: 'Todos los clientes',
}

const describe = (s: CampaignSegment, barbers: AdminBarber[]) =>
  s.type === 'inactive' ? `No vienen hace ${s.days} días` : s.type === 'barber' ? `Clientes de ${barbers.find((b) => b.id === s.barber_id)?.name ?? 'un barbero'}` : segmentLabels[s.type]

export function CampaignsTab() {
  const { toast } = useToast()
  const [segment, setSegment] = useState<CampaignSegment>({ type: 'inactive', days: 60 })
  const [name, setName] = useState('')
  const [message, setMessage] = useState('Hola {nombre}, hace rato no te vemos. ')
  const [preview, setPreview] = useState<{ count: number; sample: { name: string; email: string }[] } | null>(null)
  const [history, setHistory] = useState<AdminCampaign[]>([])
  const [barbers, setBarbers] = useState<AdminBarber[]>([])
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  const load = useCallback(async () => {
    try {
      setHistory((await api.admin.campaigns()).data)
    } catch {
      setHistory([])
    }
  }, [])

  useEffect(() => {
    void load()
    api.admin.barbers().then((r) => setBarbers(r.data)).catch(() => setBarbers([]))
  }, [load])

  useEffect(() => {
    setConfirm(false)
    if (segment.type === 'barber' && !segment.barber_id) {
      setPreview(null)
      return
    }
    const t = setTimeout(() => {
      api.admin.previewCampaign(segment).then(setPreview).catch(() => setPreview(null))
    }, 300)
    return () => clearTimeout(t)
  }, [segment])

  const send = async (event: FormEvent) => {
    event.preventDefault()
    if (!confirm) {
      setConfirm(true)
      return
    }
    setBusy(true)
    try {
      const res = await api.admin.sendCampaign({ name, message, segment })
      toast(res.message)
      setName('')
      setConfirm(false)
      await load()
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos enviar la campaña.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Campañas"
        description="Escribile a un grupo de clientes por WhatsApp o correo. Solo a clientes con cuenta que no se dieron de baja de promociones (Mi cuenta). Por WhatsApp los mensajes salen de a uno, con una pausa entre cada uno, así que una campaña grande tarda un rato en terminar de salir."
      />

      <Card title="Nueva campaña">
        <form onSubmit={send} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="¿A quiénes?"
              value={segment.type}
              onChange={(v) => setSegment(v === 'inactive' ? { type: 'inactive', days: 60 } : { type: v as CampaignSegment['type'] })}
              options={Object.entries(segmentLabels).map(([value, label]) => ({ value, label }))}
            />
            {segment.type === 'inactive' && (
              <Field label="Días sin venir" type="number" value={String(segment.days ?? 60)} onChange={(v) => setSegment({ type: 'inactive', days: Math.max(7, Number(v) || 60) })} min={7} />
            )}
            {segment.type === 'barber' && (
              <Select
                label="Barbero"
                value={segment.barber_id ? String(segment.barber_id) : ''}
                onChange={(v) => setSegment({ type: 'barber', barber_id: Number(v) || undefined })}
                options={[['', 'Elegí…'], ...barbers.map((b): [string, string] => [String(b.id), b.name])]}
              />
            )}
            <div className="border border-bone/10 p-3">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Destinatarios</p>
              <p className="mt-1 font-display text-2xl font-extrabold">{preview ? preview.count : '—'}</p>
              {preview && preview.sample.length > 0 && (
                <p className="mt-1 truncate text-[10px] text-bone/40">{preview.sample.map((s) => s.name).join(', ')}{preview.count > preview.sample.length ? '…' : ''}</p>
              )}
            </div>
          </div>
          <Field label="Nombre interno" value={name} onChange={setName} required placeholder="Promo de diciembre" />
          <TextArea label="Mensaje · {nombre} = primer nombre, {cliente} = nombre completo, {negocio} = la barbería" value={message} onChange={setMessage} rows={4} />
          <p className="text-[11px] text-bone/40">Al final se agrega: «Si no querés recibir estos mensajes, desactivalos en Mi cuenta.»</p>
          <button type="submit" disabled={busy || !preview?.count || message.trim().length < 10} className="btn-brass disabled:opacity-40">
            {confirm ? `Confirmar envío a ${preview?.count ?? 0} cliente(s)` : 'Enviar campaña'}
          </button>
        </form>
      </Card>

      <Card title="Enviadas">
        {history.length === 0 ? (
          <EmptyState text="Todavía no enviaste campañas." />
        ) : (
          <div className="divide-y divide-bone/10 border-y border-bone/10">
            {history.map((c) => (
              <div key={c.id} className="py-2 text-sm">
                <p>
                  {c.name} <span className="text-bone/40">· {describe(c.segment, barbers)} · {c.recipients} destinatario(s)</span>
                </p>
                <p className="text-[11px] text-bone/40">{c.created_at ? formatDateTime(c.created_at) : ''} · {c.created_by ?? '—'}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
