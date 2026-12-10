import { useEffect } from 'react'
import type { RefObject } from 'react'

/**
 * Tiras que se deslizan de lado (pestañas en el celular): marca con data-fade-left /
 * data-fade-right si hay más contenido hacia ese lado. El CSS (index.css) difumina ese
 * borde, así se nota que hay más pestañas para deslizar.
 */
export function useScrollFade(ref: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const max = el.scrollWidth - el.clientWidth
      el.dataset.fadeLeft = String(el.scrollLeft > 4)
      el.dataset.fadeRight = String(max - el.scrollLeft > 4)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(el)
    window.addEventListener('resize', update)
    return () => {
      el.removeEventListener('scroll', update)
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, ...deps])
}
