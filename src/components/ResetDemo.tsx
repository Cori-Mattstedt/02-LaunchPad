import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RefreshCw, X } from 'lucide-react'
import { api } from '../api'

type Preview = {
  token: string
  managed_contacts: number
  managed_events: number
  preserved_contacts: number
  replacement_contacts: number
}

export function ResetDemo({
  disabled,
  onOpenChange,
  onReset,
}: {
  disabled: boolean
  onOpenChange: (open: boolean) => void
  onReset: () => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [phrase, setPhrase] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [resetting, setResetting] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef(0)

  async function show() {
    setOpen(true)
    onOpenChange(true)
    setPhrase('')
    setError('')
    setPreview(null)
    setLoading(true)
    const current = ++request.current
    try {
      const result = await api<Preview>('/api/demo/reset/prepare', 'POST')
      if (current === request.current) setPreview(result)
    } catch (e) {
      if (current === request.current)
        setError(e instanceof Error ? e.message : 'Could not prepare reset.')
    } finally {
      if (current === request.current) setLoading(false)
    }
  }
  function close() {
    if (resetting) return
    request.current++
    setOpen(false)
    onOpenChange(false)
    trigger.current?.focus()
  }
  useEffect(() => {
    if (open && preview) input.current?.focus()
  }, [open, preview])

  async function reset() {
    if (!preview || phrase !== 'RESET DEMO' || resetting) return
    setResetting(true)
    setError('')
    try {
      await api('/api/demo/reset', 'POST', { token: preview.token, confirmation: phrase })
      await onReset()
      request.current++
      setOpen(false)
      onOpenChange(false)
      trigger.current?.focus()
    } catch (e) {
      setPreview(null) // An uncertain response must never reuse a destructive confirmation.
      setError(
        `${e instanceof Error ? e.message : 'Reset response could not be verified.'} Close this dialog, check the workspace, and reopen for a fresh preview.`,
      )
    } finally {
      setResetting(false)
    }
  }

  return (
    <>
      <button
        ref={trigger}
        className="button small reset-demo-trigger"
        disabled={disabled || resetting}
        onClick={() => void show()}
      >
        <RefreshCw size={14} />
        Reset Demo
      </button>
      {open &&
        createPortal(
          <div className="drawer-overlay reset-overlay">
            <section
              className="reset-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reset-title"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  close()
                }
                if (e.key !== 'Tab') return
                const controls = [
                  ...e.currentTarget.querySelectorAll<HTMLElement>(
                    'button:not(:disabled),input:not(:disabled)',
                  ),
                ]
                const first = controls[0],
                  last = controls[controls.length - 1]
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault()
                  last?.focus()
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault()
                  first?.focus()
                }
              }}
            >
              <div className="drawer-heading">
                <h2 id="reset-title">Reset synthetic demo data</h2>
                <button
                  className="icon-button"
                  autoFocus
                  aria-label="Close reset dialog"
                  disabled={resetting}
                  onClick={close}
                >
                  <X size={22} />
                </button>
              </div>
              <p>
                This removes only records owned by the sample-contact and Reset Demo features, along
                with their delivery history. It restores the default mapping, clears failure mode
                and setup progress, and queues three fresh synthetic contacts.
              </p>
              <p>
                <strong>
                  Manual API records, older unmarked records, saved credentials, and unrelated data
                  are preserved.
                </strong>{' '}
                Existing data is never classified by its name or email.
              </p>
              {loading && <p role="status">Preparing a scoped reset preview…</p>}
              {preview && (
                <>
                  <dl className="reset-counts">
                    <div>
                      <dt>Demo contacts to replace</dt>
                      <dd>{preview.managed_contacts}</dd>
                    </div>
                    <div>
                      <dt>Demo events to remove</dt>
                      <dd>{preview.managed_events}</dd>
                    </div>
                    <div>
                      <dt>Other contacts preserved</dt>
                      <dd>{preview.preserved_contacts}</dd>
                    </div>
                    <div>
                      <dt>Fresh demo contacts</dt>
                      <dd>{preview.replacement_contacts}</dd>
                    </div>
                  </dl>
                  <p>
                    The confirmation expires after 60 seconds. This action cannot be undone through
                    the UI.
                  </p>
                  <label className="form-label" htmlFor="reset-phrase">
                    Type RESET DEMO to confirm
                  </label>
                  <input
                    ref={input}
                    id="reset-phrase"
                    autoComplete="off"
                    value={phrase}
                    disabled={resetting}
                    onChange={(e) => setPhrase(e.target.value)}
                  />
                </>
              )}
              {error && (
                <p className="alert error" role="alert">
                  {error}
                </p>
              )}
              {resetting && (
                <p role="status">Waiting for active operations to finish. Keep this dialog open.</p>
              )}
              <div className="wizard-footer">
                <button className="button" disabled={resetting} onClick={close}>
                  Cancel
                </button>
                <button
                  className="button primary"
                  disabled={!preview || phrase !== 'RESET DEMO' || resetting}
                  onClick={() => void reset()}
                >
                  {resetting ? 'Resetting demo…' : 'Confirm Reset Demo'}
                </button>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </>
  )
}
