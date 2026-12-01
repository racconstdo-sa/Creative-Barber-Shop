import { CalendarDaysIcon } from '@heroicons/react/24/outline'
import { useSettings } from '../context/SettingsContext'
import { googleCalendarUrl, icsUrl, manageUrl } from '../lib/calendar'
import type { Appointment } from '../types'

/** Botones "Google Calendar" y "iPhone / Outlook (.ics)". */
export function AddToCalendar({ appointment, manageToken }: { appointment: Appointment; manageToken: string }) {
  const { site } = useSettings()

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">
        <CalendarDaysIcon className="h-3.5 w-3.5" /> Agregar al calendario
      </span>
      <a href={googleCalendarUrl(appointment, site, manageUrl(manageToken))} target="_blank" rel="noreferrer" className="btn-outline text-[9px]">
        Google
      </a>
      <a href={icsUrl(manageToken)} className="btn-outline text-[9px]">
        iPhone / Outlook
      </a>
    </div>
  )
}
