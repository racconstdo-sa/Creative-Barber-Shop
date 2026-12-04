// Admin · Notificaciones › Reglas: qué avisos salen y a quién del equipo le llegan.
import { useEffect, useMemo, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { NotificationRule, NotificationRuleSettings, NotificationRuleStaff } from '../../types'
import { Card, LoadingRows, Toggle } from './ui'

type Draft = Record<string, NotificationRule>

const SECTIONS: { audience: NotificationRule['audience']; title: string; description: string }[] = [
  { audience: 'staff', title: 'Avisos al equipo', description: 'Le llegan a quien tiene el permiso, por WhatsApp si tiene teléfono y si no por correo. Nunca a quien hizo el cambio.' },
  { audience: 'client', title: 'Avisos a clientes', description: 'Salen por WhatsApp o, si no se puede, por correo.' },
  { audience: 'barber', title: 'Avisos a barberos', description: 'Al barbero del turno, si tiene su cuenta vinculada. Cada barbero también puede apagarlos desde su panel.' },
]

const roleLabels: Record<string, string> = { admin: 'Admin', receptionist: 'Recepción', barber: 'Barbero' }

const toDraft = (settings: NotificationRuleSettings): Draft => Object.fromEntries(settings.rules.map((r) => [r.key, { ...r }]))

/** Lo que se manda al guardar: solo los valores que se pueden cambiar. */
const payload = (draft: Draft) => Object.fromEntries(Object.values(draft).map((r) => [r.key, {
  enabled: r.enabled,
  ...(r.user_ids !== undefined ? { user_ids: r.user_ids } : {}),
  ...(r.only_customers !== undefined ? { only_customers: r.only_customers } : {}),
  ...(r.near_threshold !== undefined ? { near_threshold: r.near_threshold } : {}),
  ...(r.max_rating !== undefined ? { max_rating: r.max_rating } : {}),
}]))

const same = (a: NotificationRule, b: NotificationRule) => JSON.stringify(payload({ x: a })) === JSON.stringify(payload({ x: b }))

export function NotificationRulesCard({ onEditText }: { onEditText?: (key: string) => void }) {
  const { toast } = useToast()
  const [settings, setSettings] = useState<NotificationRuleSettings | null>(null)
  const [draft, setDraft] = useState<Draft>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const apply = (data: NotificationRuleSettings) => {
    setSettings(data)
    setDraft(toDraft(data))
  }

  useEffect(() => {
    api.admin.notificationRules()
      .then((res) => apply(res.data))
      .catch((cause) => toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar las reglas.', 'error'))
  }, [toast])

  const dirty = useMemo(() => !!settings && settings.rules.some((r) => draft[r.key] && !same(r, draft[r.key])), [settings, draft])

  const update = (key: string, patch: Partial<NotificationRule>) => setDraft((d) => ({ ...d, [key]: { ...d[key], ...patch } }))

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const res = await api.admin.saveNotificationRules(payload(draft))
      apply(res.data)
      toast(res.message)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar las reglas.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title="Reglas" description="Elegí qué avisos salen y a quién del equipo le llegan. El texto de cada uno se edita en Mensajes.">
      {!settings ? <LoadingRows /> : (
        <div className="space-y-8">
          {SECTIONS.map((section) => {
            const rules = settings.rules.filter((r) => r.audience === section.audience)
            if (!rules.length) return null
            const groups = [...new Set(rules.map((r) => r.group))]
            return (
              <section key={section.audience} aria-label={section.title}>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-brass">{section.title}</p>
                <p className="mb-3 mt-1 text-xs text-bone/45">{section.description}</p>
                {groups.map((group) => (
                  <div key={group} className="mb-4">
                    {groups.length > 1 && <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{group}</p>}
                    <div className="divide-y divide-bone/10 border border-bone/10">
                      {rules.filter((r) => r.group === group).map((saved) => (
                        <RuleRow
                          key={saved.key}
                          rule={draft[saved.key] ?? saved}
                          staff={settings.staff}
                          onChange={(patch) => update(saved.key, patch)}
                          onEditText={saved.has_template && onEditText ? () => onEditText(saved.key) : undefined}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            )
          })}

          {error && <p className="text-xs text-red-300">{error}</p>}
          <div className="flex items-center justify-end gap-3">
            {dirty && <span className="text-xs text-bone/45">Hay cambios sin guardar.</span>}
            {dirty && (
              <button type="button" onClick={() => { apply(settings); setError(null) }} className="font-mono text-[9px] uppercase tracking-[0.12em] text-bone/40 hover:text-bone">
                Descartar
              </button>
            )}
            <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="btn-brass disabled:opacity-40">
              {saving ? 'Guardando…' : 'Guardar reglas'}
            </button>
          </div>
        </div>
      )}
    </Card>
  )
}

function RuleRow({ rule, staff, onChange, onEditText }: {
  rule: NotificationRule
  staff: NotificationRuleStaff[]
  onChange: (patch: Partial<NotificationRule>) => void
  onEditText?: () => void
}) {
  const eligible = rule.permission ? staff.filter((s) => s.permissions.includes(rule.permission as string)) : []
  const chosen = rule.user_ids ?? []
  const allIds = eligible.map((s) => s.id)
  const isOn = (id: number) => chosen.length === 0 || chosen.includes(id)
  const toggleUser = (id: number) => {
    // Sin nadie elegido le llega a todos los que tienen el permiso; sacar a uno deja elegidos al resto.
    const current = chosen.length ? chosen : allIds
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
    if (next.length === 0) return // para no avisarle a nadie, se apaga el aviso
    onChange({ user_ids: allIds.every((x) => next.includes(x)) ? [] : next })
  }

  return (
    <div className={`space-y-3 px-4 py-3 ${rule.enabled ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-start gap-3">
        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={rule.enabled}
            onChange={(e) => onChange({ enabled: e.target.checked })}
            className="mt-0.5 h-4 w-4 shrink-0 accent-brass"
            aria-label={`${rule.label}: ${rule.enabled ? 'activado' : 'apagado'}`}
          />
          <span className="min-w-0">
            <span className="block text-sm text-bone">
              {rule.label}
              {rule.email_only && <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/45">Solo correo</span>}
            </span>
            <span className="block text-xs text-bone/45">{rule.when}</span>
          </span>
        </label>
        {onEditText && (
          <button type="button" onClick={onEditText} className="shrink-0 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/40 hover:text-brass">
            Editar texto
          </button>
        )}
      </div>

      {rule.enabled && (
        <div className="space-y-3 pl-7">
          {rule.permission && (
            <div>
              <p className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">
                Le llega a {chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'persona' : 'personas'}` : `todos con permiso de ${rule.permission_label}`}
              </p>
              {eligible.length === 0 ? (
                <p className="text-xs text-amber-200/80">Nadie del equipo tiene el permiso de {rule.permission_label}.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {eligible.map((person) => {
                    const on = isOn(person.id)
                    const channel = rule.email_only ? (person.channel ? 'correo' : null) : person.channel === 'whatsapp' ? 'WhatsApp' : person.channel === 'email' ? 'correo' : null
                    return (
                      <button
                        key={person.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleUser(person.id)}
                        title={person.contact ?? 'Sin teléfono ni correo'}
                        className={`border px-2 py-1 text-left text-xs transition-colors ${on ? 'border-brass/50 text-bone' : 'border-bone/15 text-bone/40'} hover:border-brass`}
                      >
                        {person.name}
                        <span className="ml-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-bone/40">
                          {roleLabels[person.role] ?? person.role} · {channel ?? <span className="text-red-300">sin contacto</span>}
                        </span>
                      </button>
                    )
                  })}
                  {chosen.length > 0 && (
                    <button type="button" onClick={() => onChange({ user_ids: [] })} className="px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/40 hover:text-bone">
                      Todos
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {rule.only_customers !== undefined && (
            <Toggle label="Solo lo que hace el cliente" checked={rule.only_customers} onChange={(only_customers) => onChange({ only_customers })} />
          )}

          {rule.near_threshold !== undefined && (
            <label className="flex flex-wrap items-center gap-2 text-xs text-bone/60">
              Avisar que está cerca de un premio cuando le falten
              <ThresholdInput value={rule.near_threshold} onChange={(near_threshold) => onChange({ near_threshold })} />
              puntos o menos
            </label>
          )}

          {rule.max_rating !== undefined && (
            <label className="flex flex-wrap items-center gap-2 text-xs text-bone/60">
              Avisar con reseñas de
              <select
                value={rule.max_rating}
                onChange={(e) => onChange({ max_rating: Number(e.target.value) })}
                className="field-light w-auto py-1"
                aria-label="Estrellas máximas de una reseña baja"
              >
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 1 ? '1 estrella' : `${n} estrellas o menos`}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  )
}

/** Número que se puede borrar mientras se escribe: guarda solo valores válidos y al salir vuelve al último. */
function ThresholdInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])

  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={100000}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const n = Number(e.target.value)
        if (Number.isInteger(n) && n >= 1 && n <= 100000) onChange(n)
      }}
      onBlur={() => setText(String(value))}
      className="field-light w-24 py-1 text-center"
      aria-label="Puntos para considerar que está cerca de un premio"
    />
  )
}
