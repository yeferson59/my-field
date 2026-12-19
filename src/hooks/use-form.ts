import { usePreventRemove, useRouter, type Href } from 'expo-router'
import { useEffect, useRef, useState } from 'react'

import { askConfirmation, showAlert } from '@/lib/dialogs'

/** Form state: asks before leaving with unsaved changes and prevents saving twice. */
export function useForm<T extends object>(initial: T) {
  const router = useRouter()
  const [values, setValues] = useState(initial)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [finished, setFinished] = useState<{ next?: Href } | null>(null)
  const busy = useRef(false)

  usePreventRemove(dirty && !finished, ({ repeat }) => {
    if (busy.current) return // it is saving: the screen closes by itself when done
    void askConfirmation('¿Salir sin guardar?', 'Se perderá lo que escribiste.', 'Salir').then(
      (leave) => {
        if (!leave) return
        setDirty(false)
        repeat()
      }
    )
  })

  // Closes in an effect so that the exit lock is already gone.
  useEffect(() => {
    if (finished?.next) router.replace(finished.next)
    else if (finished) router.back()
  }, [finished, router])

  const update = (changes: Partial<T>) => {
    setDirty(true)
    setValues((v) => ({ ...v, ...changes }))
  }

  /**
   * Runs the action and closes the screen if it works. `false` keeps it open. With `next`, that screen
   * takes the place of the form instead of going back.
   */
  const submit = async (action: () => Promise<void | false>, next?: Href) => {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    try {
      if ((await action()) !== false) {
        setFinished({ next })
        return // still busy: the screen is closing
      }
    } catch (error) {
      showAlert('No se pudo guardar', error instanceof Error ? error.message : String(error))
    }
    busy.current = false
    setSaving(false)
  }

  return { values, update, submit, saving }
}
