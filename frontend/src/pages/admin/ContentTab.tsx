// Admin · ContentTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CheckIcon } from '@heroicons/react/24/outline'
import { useSettings } from '../../context/SettingsContext'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { SiteSettings } from '../../types'
import { Card, Field, SectionHeader, TextArea, Toggle } from './ui'

export function ContentTab() {
  const { settings, apply } = useSettings()
  const { toast } = useToast()
  const [draft, setDraft] = useState<SiteSettings>(settings)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { setDraft(settings) }, [settings])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const result = await api.admin.updateSettings(draft)
      apply(result.data)
      toast(result.message)
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.firstError() : 'No pudimos guardar el contenido.'
      setError(message)
      toast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const legal = draft.legal ?? { aviso: { intro: '', blocks: [] }, privacidad: { intro: '', blocks: [] }, terminos: { intro: '', blocks: [] } }
  const announcement = draft.announcement ?? { enabled: false, text: '', link_label: '', link_url: '' }

  const setAnnouncement = (patch: Partial<typeof announcement>) =>
    setDraft((c) => ({ ...c, announcement: { ...(c.announcement ?? announcement), ...patch } }))

  const setLegalPage = (key: 'aviso' | 'privacidad' | 'terminos', page: { intro: string; blocks: { heading: string; body: string[] }[] }) =>
    setDraft((c) => ({ ...c, legal: { ...(c.legal ?? legal), [key]: page } }))

  return (
    <form onSubmit={save} className="space-y-6">
      <SectionHeader
        title="Contenido y avisos"
        description="Editá los textos legales y el aviso del sitio. Podés usar tokens: {{name}}, {{legal_name}}, {{email}}, {{phone}}, {{address}}, {{city}}, {{cancellation_hours}}, {{points_per_quetzal}}."
      />

      <Card title="Aviso del sitio" description="Mensaje corto visible para clientes. Usalo para avisos temporales, horarios especiales o promos.">
        <div className="space-y-4">
          <Toggle checked={announcement.enabled} onChange={(enabled) => setAnnouncement({ enabled })} label="Mostrar aviso en el sitio" />
          <TextArea label="Texto del aviso" value={announcement.text} onChange={(text) => setAnnouncement({ text })} rows={2} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Texto del enlace (opcional)" value={announcement.link_label} onChange={(link_label) => setAnnouncement({ link_label })} />
            <Field label="URL del enlace (opcional)" value={announcement.link_url} onChange={(link_url) => setAnnouncement({ link_url })} placeholder="https://..." />
          </div>
        </div>
      </Card>

      <LegalPageEditor title="Aviso legal" description="Página /aviso-legal" page={legal.aviso} onChange={(page) => setLegalPage('aviso', page)} />
      <LegalPageEditor title="Privacidad" description="Página /privacidad" page={legal.privacidad} onChange={(page) => setLegalPage('privacidad', page)} />
      <LegalPageEditor title="Términos de puntos" description="Página /terminos-puntos" page={legal.terminos} onChange={(page) => setLegalPage('terminos', page)} />

      {error && <p className="border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}

      <div className="sticky bottom-4 flex flex-wrap items-center gap-3 border border-bone/15 bg-ink/95 p-4 backdrop-blur">
        <button type="submit" disabled={saving} className="btn-brass disabled:opacity-50">
          {saving ? 'Guardando…' : 'Guardar contenido'}
          <CheckIcon className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => setDraft(settings)} className="btn-outline-light">
          Descartar cambios
        </button>
      </div>
    </form>
  )
}

export function LegalPageEditor({ title, description, page, onChange }: { title: string; description: string; page: { intro: string; blocks: { heading: string; body: string[] }[] }; onChange: (page: { intro: string; blocks: { heading: string; body: string[] }[] }) => void }) {
  const updateBlock = (index: number, patch: Partial<{ heading: string; body: string[] }>) => {
    const blocks = page.blocks.map((b, i) => (i === index ? { ...b, ...patch } : b))
    onChange({ ...page, blocks })
  }
  const addBlock = () => onChange({ ...page, blocks: [...page.blocks, { heading: 'Nuevo bloque', body: [''] }] })
  const removeBlock = (index: number) => onChange({ ...page, blocks: page.blocks.filter((_, i) => i !== index) })

  return (
    <Card title={title} description={description}>
      <div className="space-y-4">
        <TextArea label="Introducción" value={page.intro} onChange={(intro) => onChange({ ...page, intro })} rows={3} />
        <div className="space-y-4">
          {page.blocks.map((block, index) => (
            <div key={index} className="border border-bone/10 p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-bone/40">Bloque {index + 1}</p>
                <button type="button" onClick={() => removeBlock(index)} className="font-mono text-[9px] uppercase tracking-[0.14em] text-red-300/70 hover:text-red-200">Quitar</button>
              </div>
              <div className="space-y-3">
                <Field label="Encabezado" value={block.heading} onChange={(heading) => updateBlock(index, { heading })} />
                <TextArea label="Párrafos (separá con una línea en blanco)" value={block.body.join('\n\n')} onChange={(value) => { const body = value.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean); updateBlock(index, { body: body.length ? body : [''] }) }} rows={4} />
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={addBlock} className="btn-outline-light">Agregar bloque</button>
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/* Premios                                                             */
/* ------------------------------------------------------------------ */
