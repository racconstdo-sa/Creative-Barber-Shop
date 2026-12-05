// Admin · ContentTab. Separado de pages/Admin.tsx; los componentes compartidos están en ./ui.
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CheckIcon } from '@heroicons/react/24/outline'
import { useSettings } from '../../context/SettingsContext'
import { useToast } from '../../context/ToastContext'
import { api, ApiError } from '../../lib/api'
import type { SiteSettings } from '../../types'
import { Card, Collapsible, Field, SectionHeader, SubTabs, TextArea, Toggle, useRememberedTab } from './ui'

type LegalKey = 'aviso' | 'privacidad' | 'terminos'
type LegalPage = { intro: string; blocks: { heading: string; body: string[] }[] }

const contentSections = [
  { key: 'announcement', label: 'Aviso del sitio' },
  { key: 'aviso', label: 'Aviso legal', path: '/aviso-legal' },
  { key: 'privacidad', label: 'Privacidad', path: '/privacidad' },
  { key: 'terminos', label: 'Términos de puntos', path: '/terminos-puntos' },
] as const
type ContentSection = (typeof contentSections)[number]['key']
const contentSectionKeys = contentSections.map((t) => t.key)

const emptyLegal: Record<LegalKey, LegalPage> = { aviso: { intro: '', blocks: [] }, privacidad: { intro: '', blocks: [] }, terminos: { intro: '', blocks: [] } }

export function ContentTab() {
  const { settings, apply } = useSettings()
  const { toast } = useToast()
  const [draft, setDraft] = useState<SiteSettings>(settings)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [section, setSection] = useRememberedTab<ContentSection>('content', contentSectionKeys)

  useEffect(() => { setDraft(settings) }, [settings])

  const legal = draft.legal ?? emptyLegal
  const announcement = draft.announcement ?? { enabled: false, text: '', link_label: '', link_url: '' }

  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  const dirty: Record<ContentSection, boolean> = {
    announcement: !same(draft.announcement, settings.announcement),
    aviso: !same(draft.legal?.aviso, settings.legal?.aviso),
    privacidad: !same(draft.legal?.privacidad, settings.legal?.privacidad),
    terminos: !same(draft.legal?.terminos, settings.legal?.terminos),
  }
  const dirtyLabels = contentSections.filter((t) => dirty[t.key]).map((t) => t.label)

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
      // El campo con error puede estar en otra pestaña: "legal.privacidad.blocks.0.heading" → Privacidad.
      const parts = cause instanceof ApiError ? (Object.keys(cause.errors)[0] ?? '').split('.') : []
      const target = parts[0] === 'announcement' ? 'announcement' : parts[0] === 'legal' ? parts[1] : undefined
      if (target && (contentSectionKeys as readonly string[]).includes(target)) setSection(target as ContentSection)
    } finally {
      setSaving(false)
    }
  }

  const setAnnouncement = (patch: Partial<typeof announcement>) =>
    setDraft((c) => ({ ...c, announcement: { ...(c.announcement ?? announcement), ...patch } }))

  const setLegalPage = (key: LegalKey, page: LegalPage) =>
    setDraft((c) => ({ ...c, legal: { ...(c.legal ?? legal), [key]: page } }))

  const current = contentSections.find((t) => t.key === section)

  return (
    <form onSubmit={save} className="space-y-6">
      <SectionHeader
        title="Contenido y avisos"
        description="Editá los textos legales y el aviso del sitio. Podés usar tokens: {{name}}, {{legal_name}}, {{email}}, {{phone}}, {{address}}, {{city}}, {{cancellation_hours}}, {{points_per_quetzal}}."
      />

      <SubTabs label="Secciones de contenido" value={section} onChange={setSection} tabs={contentSections.map((t) => ({ key: t.key, label: t.label, dirty: dirty[t.key] }))} />

      {section === 'announcement' && (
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
      )}

      {current && current.key !== 'announcement' && (
        <LegalPageEditor
          key={current.key}
          title={current.label}
          description={`Página ${current.path}`}
          page={legal[current.key]}
          onChange={(page) => setLegalPage(current.key, page)}
        />
      )}

      {error && <p className="border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}

      <div className="sticky bottom-4 z-10 flex items-center gap-3 border border-bone/15 bg-ink/95 p-3 backdrop-blur sm:flex-wrap sm:p-4">
        <button type="submit" disabled={saving} className="btn-brass shrink-0 disabled:opacity-50">
          {saving ? 'Guardando…' : 'Guardar'}
          <CheckIcon className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => setDraft(settings)} disabled={dirtyLabels.length === 0} className="btn-outline-light shrink-0 disabled:opacity-40">
          Descartar
        </button>
        <p className="hidden font-mono text-[9px] uppercase tracking-[0.14em] text-bone/35 sm:block">
          {dirtyLabels.length === 0 ? 'Sin cambios' : `Cambios sin guardar en: ${dirtyLabels.join(', ')}`}
        </p>
      </div>
    </form>
  )
}

export function LegalPageEditor({ title, description, page, onChange }: { title: string; description: string; page: LegalPage; onChange: (page: LegalPage) => void }) {
  // Un bloque recién agregado se abre solo; los demás arrancan cerrados (una página legal tiene muchos).
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const updateBlock = (index: number, patch: Partial<{ heading: string; body: string[] }>) => {
    const blocks = page.blocks.map((b, i) => (i === index ? { ...b, ...patch } : b))
    onChange({ ...page, blocks })
  }
  const addBlock = () => {
    setOpenIndex(page.blocks.length)
    onChange({ ...page, blocks: [...page.blocks, { heading: 'Nuevo bloque', body: [''] }] })
  }
  const removeBlock = (index: number) => {
    if (!window.confirm(`¿Quitar el bloque «${page.blocks[index]?.heading || index + 1}»?`)) return
    onChange({ ...page, blocks: page.blocks.filter((_, i) => i !== index) })
  }

  return (
    <Card title={title} description={description}>
      <div className="space-y-4">
        <TextArea label="Introducción" value={page.intro} onChange={(intro) => onChange({ ...page, intro })} rows={3} />
        <div className="space-y-2">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-bone/40">{page.blocks.length} bloque(s)</p>
          {page.blocks.map((block, index) => (
            <Collapsible
              key={`${index}-${openIndex === index ? 'open' : 'closed'}`}
              title={`${index + 1}. ${block.heading || 'Sin encabezado'}`}
              hint={block.body[0] ? `${block.body[0].slice(0, 90)}${block.body[0].length > 90 ? '…' : ''}` : undefined}
              defaultOpen={openIndex === index}
            >
              <Field label="Encabezado" value={block.heading} onChange={(heading) => updateBlock(index, { heading })} />
              <TextArea label="Párrafos (separá con una línea en blanco)" value={block.body.join('\n\n')} onChange={(value) => { const body = value.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean); updateBlock(index, { body: body.length ? body : [''] }) }} rows={4} />
              <button type="button" onClick={() => removeBlock(index)} className="font-mono text-[9px] uppercase tracking-[0.14em] text-red-300/70 hover:text-red-200">Quitar bloque</button>
            </Collapsible>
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
