// Admin · Notificaciones › Mensajes: portada de WhatsApp y texto de cada aviso a clientes.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowPathIcon, ChevronDownIcon, PhotoIcon } from '@heroicons/react/24/outline'
import { useToast } from '../../context/ToastContext'
import { api, ApiError, apiUrl } from '../../lib/api'
import type { MessageTemplate, MessageTemplateSettings } from '../../types'
import { Card, EmptyState, LoadingRows, Toggle } from './ui'

/** Datos de ejemplo para la vista previa. */
const SAMPLE: Record<string, string> = {
  nombre: 'Hugo',
  cliente: 'Hugo Díaz',
  codigo: 'CB-WSJDPM',
  fecha: '03/12/2026',
  hora: '16:00',
  servicio: 'Corte clásico',
  barbero: 'Diego',
  enlace: 'https://tudominio.com/turno/…',
  negocio: 'Creative Barber Shop',
  puntos: '50',
  dias: '28',
  total: 'Q150.00',
  estado: 'listo para retirar',
  estado_anterior: 'pendiente',
  saldo: '850',
  premio_listo: 'Perfilado de barba',
  premio: 'Corte clásico gratis',
  faltan: '50',
  productos: '• 2 × Pomada mate 99\n• 1 × Gorra Creative',
  telefono: '+502 5555 0004',
  producto: 'Pomada mate 99',
  stock: '3',
  minimo: '3',
  antes: '02/12/2026 15:00',
  estrellas: '2',
  comentario: 'Tuve que esperar bastante.',
}

/** Igual que MessageTemplates::render del backend: {dato} y [tramos opcionales]. */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  const value = (name: string) => (vars[name] ?? '').trim()
  let text = template.replace(/\[([^[\]]*)\]/g, (_, inner: string) => {
    const names = [...inner.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1])
    return names.some((name) => value(name) === '') ? '' : inner
  })
  text = text.replace(/\{([a-z_]+)\}/g, (match, name: string) => (name in vars ? value(name) : match))
  text = text.replace(/[ \t]+/g, ' ').replace(/ +([.,;:!?])/g, '$1')
  text = text.split('\n').map((line) => line.trim()).join('\n')
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

type Draft = Record<string, { body: string; cover: boolean }>

const toDraft = (settings: MessageTemplateSettings): Draft =>
  Object.fromEntries(settings.templates.map((t) => [t.key, { body: t.body, cover: t.cover }]))

/** focusKey: abre esa plantilla (p. ej. desde «Editar texto» en Reglas). */
export function MessageTemplatesCard({ focusKey }: { focusKey?: string | null } = {}) {
  const { toast } = useToast()
  const [settings, setSettings] = useState<MessageTemplateSettings | null>(null)
  const [hidden, setHidden] = useState(false)
  const [draft, setDraft] = useState<Draft>({})
  const [cover, setCover] = useState<string | null>(null)
  // Todas arrancan cerradas (con una abierta la lista ocupaba varias pantallas), salvo la pedida desde Reglas.
  const [open, setOpen] = useState<string | null>(focusKey ?? null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const apply = (data: MessageTemplateSettings) => {
    setSettings(data)
    setDraft(toDraft(data))
    setCover(data.cover_image)
  }

  useEffect(() => {
    api.admin.messageTemplates()
      .then((res) => apply(res.data))
      .catch((cause) => {
        if (cause instanceof ApiError && cause.status === 403) setHidden(true)
        else toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos cargar los mensajes.', 'error')
      })
  }, [toast])

  useEffect(() => {
    if (!focusKey || !settings) return
    setOpen(focusKey)
    requestAnimationFrame(() => document.getElementById(`tpl-${focusKey}`)?.scrollIntoView?.({ block: 'center' }))
  }, [focusKey, settings])

  const dirty = useMemo(() => {
    if (!settings) return false
    if ((cover ?? null) !== (settings.cover_image ?? null)) return true
    return settings.templates.some((t) => draft[t.key]?.body !== t.body || draft[t.key]?.cover !== t.cover)
  }, [settings, draft, cover])

  const groups = useMemo(() => {
    const map = new Map<string, MessageTemplate[]>()
    for (const t of settings?.templates ?? []) map.set(t.group, [...(map.get(t.group) ?? []), t])
    return [...map.entries()]
  }, [settings])

  if (hidden) return <EmptyState text="Tu usuario no tiene permiso para editar los mensajes." />

  const coverSrc = cover ?? (settings?.has_cover ? apiUrl(`/notification-cover?v=${settings.cover_version}`) : null)

  const uploadCover = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const res = await api.admin.upload(file, 'share')
      setCover(res.url)
      toast('Portada subida. Guardá los cambios para usarla.')
    } catch (cause) {
      toast(cause instanceof ApiError ? cause.firstError() : 'No pudimos subir la imagen.', 'error')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const save = async () => {
    setSaving(true)
    setErrors({})
    try {
      const res = await api.admin.saveMessageTemplates({ cover_image: cover, templates: draft })
      apply(res.data)
      toast(res.message)
    } catch (cause) {
      if (cause instanceof ApiError) {
        const byKey: Record<string, string> = {}
        for (const [field, messages] of Object.entries(cause.errors)) {
          const key = field.match(/^templates\.(.+)\.body$/)?.[1] ?? field
          byKey[key] = messages[0]
        }
        setErrors(byKey)
        const firstKey = Object.keys(byKey).find((k) => draft[k])
        if (firstKey) setOpen(firstKey)
        toast(cause.firstError(), 'error')
      } else {
        toast('No pudimos guardar los mensajes.', 'error')
      }
    } finally {
      setSaving(false)
    }
  }

  const setBody = (key: string, body: string) => setDraft((d) => ({ ...d, [key]: { ...d[key], body } }))

  const insertVar = (key: string, name: string) => {
    const el = document.getElementById(`tpl-${key}`) as HTMLTextAreaElement | null
    const body = draft[key]?.body ?? ''
    const token = `{${name}}`
    if (!el) return setBody(key, body + token)
    const start = el.selectionStart ?? body.length
    const end = el.selectionEnd ?? body.length
    setBody(key, body.slice(0, start) + token + body.slice(end))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  return (
    <Card title="Mensajes" description="Portada y texto de los avisos que reciben los clientes y el equipo por WhatsApp o correo.">
      {!settings ? <LoadingRows /> : (
        <div className="space-y-6">
          {/* Portada */}
          <div className="flex flex-wrap items-start gap-4 border border-bone/10 p-4">
            <div className="h-28 w-44 shrink-0 overflow-hidden border border-bone/15 bg-bone/5">
              {coverSrc ? <img src={coverSrc} alt="Portada de WhatsApp" className="h-full w-full object-cover" /> : (
                <div className="flex h-full w-full items-center justify-center text-bone/25"><PhotoIcon className="h-7 w-7" /></div>
              )}
            </div>
            <div className="min-w-[220px] flex-1 space-y-2 text-sm">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Portada de WhatsApp</p>
              <p className="text-bone/60">
                Foto que acompaña a los mensajes marcados <span className="text-bone">Con portada</span>. El texto va abajo, como pie de foto.
                {!cover && ' Ahora se usa la foto de fábrica.'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="inline-flex items-center gap-2 border border-bone/25 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/60 transition-colors hover:border-brass hover:text-brass disabled:opacity-40">
                  <ArrowPathIcon className={`h-3.5 w-3.5 ${uploading ? 'animate-spin' : ''}`} />
                  {uploading ? 'Subiendo…' : 'Cambiar portada'}
                </button>
                {cover && (
                  <button type="button" onClick={() => setCover(null)} className="font-mono text-[9px] uppercase tracking-[0.12em] text-bone/35 hover:text-bone">
                    Usar la de fábrica
                  </button>
                )}
                <span className="text-[10px] text-bone/25">JPG, PNG o WebP · máx. 4 MB · ideal 1200 px de ancho</span>
              </div>
              {errors.cover_image && <p className="text-xs text-red-300">{errors.cover_image}</p>}
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void uploadCover(e.target.files?.[0])} className="hidden" />
            </div>
          </div>

          <p className="text-xs text-bone/45">
            Tocá un dato para insertarlo donde está el cursor. Lo que va entre <span className="font-mono text-bone/70">[corchetes]</span> solo
            se manda si sus datos existen, por ejemplo <span className="font-mono text-bone/70">[ con {'{barbero}'}]</span>.
          </p>

          {/* Plantillas */}
          {groups.map(([group, templates]) => (
            <div key={group}>
              <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{group}</p>
              <div className="divide-y divide-bone/10 border border-bone/10">
                {templates.map((t) => {
                  const d = draft[t.key] ?? { body: t.body, cover: t.cover }
                  const isOpen = open === t.key
                  const preview = renderTemplate(d.body, SAMPLE)
                  const customized = d.body.trim() !== t.default_body
                  return (
                    <div key={t.key}>
                      <button type="button" onClick={() => setOpen(isOpen ? null : t.key)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-bone/[0.03]">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-bone">
                            {t.label}
                            {customized && <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.12em] text-brass">Editado</span>}
                            {d.cover && <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.12em] text-bone/45">Con portada</span>}
                          </p>
                          <p className="truncate text-xs text-bone/40">{isOpen ? t.when : preview}</p>
                        </div>
                        <ChevronDownIcon className={`h-4 w-4 shrink-0 text-bone/40 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </button>

                      {isOpen && (
                        <div className="grid gap-5 px-4 pb-5 lg:grid-cols-2">
                          <div className="space-y-3">
                            <label className="block">
                              <span className="mb-1.5 flex justify-between font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">
                                <span>Texto</span>
                                <span className={d.body.length > settings.max_length ? 'text-red-300' : ''}>{d.body.length}/{settings.max_length}</span>
                              </span>
                              <textarea id={`tpl-${t.key}`} value={d.body} onChange={(e) => setBody(t.key, e.target.value)} rows={6} className="field-light resize-y font-sans" />
                            </label>
                            {errors[t.key] && <p className="text-xs text-red-300">{errors[t.key]}</p>}
                            <div className="flex flex-wrap gap-1.5">
                              {t.vars.map((v) => (
                                <button key={v.name} type="button" title={v.description} onClick={() => insertVar(t.key, v.name)} className="border border-bone/15 px-2 py-1 font-mono text-[10px] text-bone/60 hover:border-brass hover:text-brass">
                                  {`{${v.name}}`}
                                </button>
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                              <Toggle label="Con portada" checked={d.cover} onChange={(cover) => setDraft((all) => ({ ...all, [t.key]: { ...d, cover } }))} />
                              {customized && (
                                <button type="button" onClick={() => setBody(t.key, t.default_body)} className="font-mono text-[9px] uppercase tracking-[0.12em] text-bone/40 hover:text-bone">
                                  Restaurar texto de fábrica
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Vista previa estilo WhatsApp */}
                          <div>
                            <p className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">Vista previa (datos de ejemplo)</p>
                            <div className="rounded-md bg-[#0b141a] p-4">
                              <div className="ml-auto max-w-[300px] overflow-hidden rounded-lg bg-[#005c4b] text-[13px] leading-snug text-[#e9edef] shadow">
                                {d.cover && coverSrc && <img src={coverSrc} alt="" className="block max-h-44 w-full object-cover p-1 pb-0 [border-radius:10px]" />}
                                <p className="whitespace-pre-wrap break-words px-2.5 py-2">
                                  {preview.split(/(https?:\/\/\S+)/).map((part, i) => (
                                    /^https?:\/\//.test(part) ? <span key={i} className="text-[#53bdeb] underline">{part}</span> : part
                                  ))}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}

          {/* Pegado al pie: con 14 mensajes, el botón quedaba lejos del que se estaba editando. */}
          <div className="sticky bottom-4 z-10 flex items-center justify-end gap-3 border border-bone/15 bg-ink/95 p-3 backdrop-blur">
            {dirty && <span className="text-xs text-bone/45">Hay cambios sin guardar.</span>}
            {dirty && (
              <button type="button" onClick={() => { apply(settings); setErrors({}) }} className="font-mono text-[9px] uppercase tracking-[0.12em] text-bone/40 hover:text-bone">
                Descartar
              </button>
            )}
            <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="btn-brass disabled:opacity-40">
              {saving ? 'Guardando…' : 'Guardar mensajes'}
            </button>
          </div>
        </div>
      )}
    </Card>
  )
}
