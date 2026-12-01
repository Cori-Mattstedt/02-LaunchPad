import React, { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleHelp,
  Clock3,
  Code2,
  Database,
  ExternalLink,
  FlaskConical,
  GitBranch,
  Layers3,
  LayoutDashboard,
  Loader2,
  Orbit,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Rocket,
  Settings2,
  ShieldCheck,
  Unplug,
  Webhook,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import './styles.css'
import { api } from './api'
import { ResetDemo } from './components/ResetDemo'
import { WorkerHealthNotice, type WorkerReport } from './components/WorkerHealthNotice'

type Page =
  'Overview' | 'Setup wizard' | 'Field mapping' | 'Event activity' | 'Failure lab' | 'Playbook'
type Contact = {
  id: string
  first_name: string
  last_name: string
  email: string
  company: string
  plan: string
  version: number
}
type Customer = {
  external_id: string
  name: string
  email: string
  organization: string
  tier: string
  source_version: number
  mapping_revision?: number
}
type Event = {
  id: string
  status: string
  attempts: number
  created: number
  last_error: string | null
  response_code: number | null
  next_attempt: number
}
type Mapping = Record<'name' | 'email' | 'organization' | 'tier', string>
type Connection = { ok: boolean; code: number | null; latency_ms?: number; detail: unknown }
type State = {
  contacts: Contact[]
  customers: Customer[]
  events: Event[]
  counts: Record<string, number>
  total_events: number
  mapping: Mapping
  mapping_revision: number
  failure: string
  setup_complete: boolean
  connection_test: { crm: Connection; support: Connection; tested_at: number } | null
  worker_enabled: boolean
  worker?: WorkerReport
  resetting: boolean
}
type Detail = Event & {
  payload: unknown
  attempt_log: {
    id: number
    time: number
    status_code: number | null
    error: string | null
    duration_ms: number
  }[]
}

const date = (time: number) =>
  new Date(time * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
const short = (id: string) => id.slice(0, 8)
function Icon({ icon: Component, size = 18 }: { icon: LucideIcon; size?: number }) {
  return <Component size={size} strokeWidth={1.7} aria-hidden="true" />
}
function Badge({ status }: { status: string }) {
  return (
    <span className={`badge ${status}`}>
      <span />
      {status.replaceAll('_', ' ')}
    </span>
  )
}
function App() {
  const [page, setPage] = useState<Page>('Overview')
  const [state, setState] = useState<State | null>(null)
  const [offline, setOffline] = useState(false)
  const [busy, setBusy] = useState('')
  const [resetOpen, setResetOpen] = useState(false)
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [filter, setFilter] = useState('all')
  const [mapping, setMapping] = useState<Mapping | null>(null)
  const [step, setStep] = useState(0)
  const [tokens, setTokens] = useState({
    crm_token: 'crm_demo_launchpad',
    support_token: 'support_demo_launchpad',
  })
  const refresh = useCallback(async () => {
    try {
      const data = await api<State>('/api/state')
      setState(data)
      setMapping((old) => old ?? data.mapping)
      setOffline(false)
    } catch {
      setOffline(true)
    }
  }, [])
  useEffect(() => {
    void refresh()
    const timer = setInterval(() => void refresh(), 2000)
    return () => clearInterval(timer)
  }, [refresh])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 7000)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    if (!selected) {
      setDetail(null)
      return
    }
    let active = true
    const read = () =>
      api<Detail>(`/api/events/${selected}`)
        .then((d) => {
          if (active) setDetail(d)
        })
        .catch(() => {
          if (active) setNotice({ message: 'Could not load event details.', error: true })
        })
    void read()
    const timer = setInterval(() => void read(), 2000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [selected])
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])

  async function action(label: string, work: () => Promise<unknown>, message: string) {
    setBusy(label)
    try {
      await work()
      await refresh()
      setNotice({ message, error: false })
      return true
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'Request failed', error: true })
      return false
    } finally {
      setBusy('')
    }
  }
  const runContact = () =>
    action(
      'contact',
      () => api('/api/demo/contact', 'POST'),
      'CRM contact created. A signed webhook is queued for delivery.',
    )
  const replay = (id: string) =>
    action(
      'replay',
      async () => {
        const result = await api<{ status: string; status_code: number }>(
          `/api/events/${id}/replay`,
          'POST',
        )
        if (result.status !== 'delivered')
          throw new Error(
            `Delivery ${result.status} · HTTP ${result.status_code ?? 'network error'}. Open attempt history for the cause.`,
          )
      },
      'Event delivered. The same event ID is safe to replay.',
    )
  const nav: [Page, LucideIcon][] = [
    ['Overview', LayoutDashboard],
    ['Setup wizard', Settings2],
    ['Field mapping', GitBranch],
    ['Event activity', Radio],
    ['Failure lab', FlaskConical],
  ]
  const delivered = state?.counts.delivered ?? 0
  const failed = state?.counts.failed ?? 0
  const pending =
    (state?.counts.pending ?? 0) + (state?.counts.retrying ?? 0) + (state?.counts.delivering ?? 0)
  const success = state?.total_events ? Math.round((delivered / state.total_events) * 100) : null
  const connection = state?.connection_test
  const configured = !!connection?.crm.ok && !!connection?.support.ok
  const degraded =
    offline ||
    state?.worker?.status !== 'healthy' ||
    state?.failure !== 'none' ||
    failed > 0 ||
    connection?.crm.ok === false ||
    connection?.support.ok === false

  function renderEventTable(events: Event[]) {
    return (
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Event / source</th>
              <th>Delivery status</th>
              <th>Attempts</th>
              <th>Received</th>
              <th aria-label="Details" />
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} onClick={() => setSelected(e.id)}>
                <td>
                  <button className="event-link" onClick={() => setSelected(e.id)}>
                    <span className="mini-icon">
                      <Webhook size={16} />
                    </span>
                    <span>
                      contact.upserted
                      <small className="mono">evt_{short(e.id)} · CRM → Support</small>
                    </span>
                  </button>
                </td>
                <td>
                  <Badge status={e.status} />
                </td>
                <td className="mono">{String(e.attempts).padStart(2, '0')}</td>
                <td className="muted mono">{date(e.created)}</td>
                <td>
                  <ChevronRight size={15} />
                </td>
              </tr>
            ))}
            {!events.length && (
              <tr>
                <td colSpan={5}>
                  <div className="empty">
                    <Radio size={22} />
                    <strong>No events yet</strong>
                    <span>Create a sample contact to trace its first delivery.</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    )
  }
  const saveMapping = () =>
    action(
      'mapping',
      () => api('/api/mapping', 'PUT', mapping),
      'Mapping saved. New deliveries use this mapping; sync existing records to apply it.',
    )

  return (
    <div className="app-shell">
      <aside className="sidebar" inert={!!selected || resetOpen}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault()
            setPage('Overview')
          }}
        >
          <span className="brand-mark">
            <Orbit size={25} />
          </span>
          LaunchPad
        </a>
        <div className="workspace">
          <div className="workspace-avatar">
            19
            <span />
          </div>
          <div>
            <strong>19-AI-89</strong>
            <small>Implementation workspace</small>
          </div>
          <Layers3 size={15} />
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {nav.map(([label, icon]) => (
            <button
              key={label}
              className={page === label ? 'nav-item active' : 'nav-item'}
              onClick={() => setPage(label)}
            >
              <Icon icon={icon} />
              <span>{label}</span>
              {label === 'Event activity' && pending > 0 && <b>{pending}</b>}
              {page === label && <span className="nav-dot" />}
            </button>
          ))}
          <button className="nav-item mobile-only" onClick={() => setPage('Playbook')}>
            <BookOpen size={15} />
            Playbook
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="lab-note">
            <div>
              <span className="pulse-dot" />
              LOCAL SANDBOX
            </div>
            <p>
              Real requests.
              <br />
              Room to experiment.
            </p>
            <small>100% synthetic customer data</small>
          </div>
          <button
            className={`nav-item ${page === 'Playbook' ? 'active' : ''}`}
            onClick={() => setPage('Playbook')}
          >
            <BookOpen size={18} />
            Implementation playbook
            <ArrowUpRight size={14} />
          </button>
          <a className="nav-item" href="/docs" target="_blank" rel="noreferrer">
            <Code2 size={18} />
            API reference
            <ExternalLink size={13} />
          </a>
          <div className="profile">
            <div className="profile-avatar">SE</div>
            <div>
              <strong>Solutions engineer</strong>
              <small>Local demo workspace</small>
            </div>
            <CircleHelp size={17} />
          </div>
        </div>
      </aside>
      <div className="main-shell" inert={!!selected || resetOpen}>
        <header className="topbar">
          <div>
            <span className="crumb">Workspace</span>
            <ChevronRight size={13} />
            <span>{page}</span>
          </div>
          <div className="topbar-right">
            <ResetDemo
              disabled={!!busy || offline || !state?.worker}
              onOpenChange={(open) => {
                setResetOpen(open)
                if (open) setSelected(null)
              }}
              onReset={async () => {
                const next = await api<State>('/api/state')
                setState(next)
                setMapping(next.mapping)
                setSelected(null)
                setFilter('all')
                setStep(0)
                setPage('Overview')
                setNotice({
                  message:
                    'Demo data reset. Three fresh contacts queued; other records and saved credentials preserved.',
                  error: false,
                })
              }}
            />
            <span className={`live-label ${offline ? 'red' : ''}`}>
              <span className="pulse-dot" />
              {offline ? 'Backend offline' : 'Local environment'}
            </span>
            <span className="top-divider" />
            <span className="version mono">v1.0</span>
          </div>
        </header>
        <main>
          {state && !offline && <WorkerHealthNotice report={state.worker} />}
          {offline && (
            <div className="alert error">
              <Unplug size={18} />
              <span>
                Backend unavailable. Start FastAPI on port 8000. Showing the last received data.
              </span>
              <button onClick={() => void refresh()}>Reconnect</button>
            </div>
          )}
          {!state ? (
            <div className="initial-state">
              <Rocket size={36} />
              <h1>Preparing your workspace</h1>
              <p>
                {offline
                  ? 'Run the backend using the installation instructions in README.md.'
                  : 'Connecting to the local integration API…'}
              </p>
              <button className="button" onClick={() => void refresh()}>
                Retry connection
              </button>
            </div>
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">19-AI-89 / IMPLEMENTATION LAB</div>
                  <h1>
                    {page === 'Overview'
                      ? 'Integration overview'
                      : page === 'Setup wizard'
                        ? 'A good launch starts here.'
                        : page === 'Field mapping'
                          ? 'Make your data speak the same language.'
                          : page === 'Event activity'
                            ? 'Every event. Every attempt.'
                            : page === 'Failure lab'
                              ? 'Break it. Understand it. Fix it.'
                              : 'Your implementation playbook.'}
                  </h1>
                  <p>
                    {page === 'Overview'
                      ? 'Two systems, one connected customer experience.'
                      : page === 'Setup wizard'
                        ? 'Configure, test, and verify your first customer handoff.'
                        : page === 'Field mapping'
                          ? 'Translate CRM contact fields into Support customer records.'
                          : page === 'Event activity'
                            ? 'Follow real webhook deliveries from source to destination.'
                            : page === 'Failure lab'
                              ? 'Practice recovery with controlled failures in your local workspace.'
                              : 'A practical walkthrough of the work behind a reliable integration.'}
                  </p>
                </div>
                {page === 'Overview' && (
                  <button
                    className="button primary"
                    disabled={!!busy || offline}
                    onClick={() =>
                      void action(
                        'sync',
                        () => api('/api/sync', 'POST'),
                        'Sync queued. Follow each record in Event activity.',
                      )
                    }
                  >
                    <RefreshCw size={16} className={busy === 'sync' ? 'spin' : ''} />
                    Run sync
                    <ArrowUpRight size={15} />
                  </button>
                )}
              </div>

              {page === 'Overview' && (
                <>
                  {!state.setup_complete && (
                    <div className="setup-banner">
                      <div className="banner-icon">
                        <Rocket size={21} />
                      </div>
                      <div>
                        <strong>Your implementation, ready for takeoff.</strong>
                        <p>Connect both systems and verify a signed webhook in the setup wizard.</p>
                      </div>
                      <button
                        onClick={() => {
                          setStep(0)
                          setPage('Setup wizard')
                        }}
                      >
                        Continue setup
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  )}
                  <div className="metrics-grid">
                    <Metric
                      label="Synced customers"
                      value={String(state.customers.length).padStart(2, '0')}
                      icon={Database}
                      foot={`${state.contacts.length} contacts in CRM`}
                    />
                    <Metric
                      label="Delivery success"
                      value={success === null ? '—' : `${success}%`}
                      icon={ShieldCheck}
                      foot={
                        state.total_events
                          ? `${delivered} of ${state.total_events} events delivered`
                          : 'Awaiting first delivery'
                      }
                    />
                    <Metric
                      label="In the pipeline"
                      value={String(pending).padStart(2, '0')}
                      icon={Activity}
                      foot={pending ? 'Queued or retrying delivery' : 'All caught up'}
                    />
                    <Metric
                      label="Needs attention"
                      value={String(failed).padStart(2, '0')}
                      icon={FlaskConical}
                      foot={failed ? 'Open event logs to investigate' : 'No failed deliveries'}
                      warning={failed > 0}
                    />
                  </div>
                  <div className="overview-grid">
                    <section className="panel connection-panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Your integration</h2>
                          <p>A reliable handoff from sales to service.</p>
                        </div>
                        <Badge
                          status={degraded ? 'attention' : delivered ? 'operational' : 'ready'}
                        />
                      </div>
                      <div className="system-flow">
                        <System
                          name="19-AI-89 CRM"
                          caption="Source · Contacts API"
                          kind="crm"
                          connected={!!connection?.crm.ok}
                        />
                        <div className="flow-path">
                          <div className="flow-line">
                            <span />
                            <ArrowRight size={18} />
                            <span />
                          </div>
                          <span className="mono">SIGNED WEBHOOK</span>
                          <small>One-way sync</small>
                        </div>
                        <System
                          name="19-AI-89 Support"
                          caption="Destination · Customers API"
                          kind="support"
                          connected={!!connection?.support.ok}
                        />
                      </div>
                      <div className="connection-footer">
                        <span>
                          <ShieldCheck size={15} />
                          HMAC-SHA256 verified
                        </span>
                        <span>
                          <CheckCircle2 size={15} />
                          Idempotent by design
                        </span>
                        <button onClick={() => setPage('Field mapping')}>
                          View mapping
                          <ArrowUpRight size={13} />
                        </button>
                      </div>
                    </section>
                    <section className="panel launch-panel">
                      <div className="panel-heading">
                        <h2>Launch checklist</h2>
                        <span className="mono muted">
                          {Number(configured) +
                            Number(!!mapping) +
                            Number(delivered > 0) +
                            Number(state.setup_complete)}
                          /4
                        </span>
                      </div>
                      <Checklist
                        done={configured}
                        label="Test API connections"
                        caption="Authenticate both systems"
                        onClick={() => {
                          setStep(1)
                          setPage('Setup wizard')
                        }}
                      />
                      <Checklist
                        done={!!mapping}
                        label="Map customer fields"
                        caption="4 destination fields configured"
                        onClick={() => setPage('Field mapping')}
                      />
                      <Checklist
                        done={delivered > 0}
                        label="Verify webhook delivery"
                        caption="Signed, validated, synchronized"
                        onClick={() => setPage('Event activity')}
                      />
                      <Checklist
                        done={state.setup_complete}
                        label="Complete implementation"
                        caption="Review and launch your workflow"
                        onClick={() => {
                          setStep(3)
                          setPage('Setup wizard')
                        }}
                      />
                    </section>
                  </div>
                  <section className="panel">
                    <div className="panel-heading">
                      <div className="heading-with-icon">
                        <span className="section-icon">
                          <Radio size={18} />
                        </span>
                        <div>
                          <h2>Recent event activity</h2>
                          <p>A live view of your latest customer handoffs.</p>
                        </div>
                      </div>
                      <div className="row-actions">
                        <button
                          className="button small"
                          disabled={!!busy || offline}
                          onClick={() => void runContact()}
                        >
                          <Plus size={15} />
                          Sample contact
                        </button>
                        <button className="text-button" onClick={() => setPage('Event activity')}>
                          View all
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                    {renderEventTable(state.events.slice(0, 5))}
                    <div className="panel-foot">
                      <span className="pulse-dot" />
                      Polling local API every 2 seconds
                      <span className="mono">
                        {state.events.length
                          ? `LAST EVENT ${date(state.events[0].created)}`
                          : 'WAITING FOR FIRST EVENT'}
                      </span>
                    </div>
                  </section>
                  <section className="panel customer-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Customer handoffs</h2>
                        <p>Source records alongside their destination status.</p>
                      </div>
                      <span className="subtle-label">SYNTHETIC DATA ONLY</span>
                    </div>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Customer</th>
                            <th>Organization</th>
                            <th>Plan</th>
                            <th>Support record</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.contacts.slice(0, 6).map((c) => {
                            const target = state.customers.find((s) => s.external_id === c.id)
                            return (
                              <tr key={c.id}>
                                <td>
                                  <div className="person">
                                    <span>
                                      {c.first_name[0]}
                                      {c.last_name[0]}
                                    </span>
                                    <div>
                                      {c.first_name} {c.last_name}
                                      <small>{c.email}</small>
                                    </div>
                                  </div>
                                </td>
                                <td>{c.company}</td>
                                <td>
                                  <span className="plan-label">{c.plan}</span>
                                </td>
                                <td>
                                  <Badge
                                    status={
                                      target &&
                                      target.source_version >= c.version &&
                                      (target.mapping_revision ?? 1) >= state.mapping_revision
                                        ? 'synced'
                                        : 'pending'
                                    }
                                  />
                                </td>
                              </tr>
                            )
                          })}
                          {!state.contacts.length && (
                            <tr>
                              <td colSpan={4}>
                                <div className="empty">
                                  Your first sample contact will appear here.
                                </div>
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}

              {page === 'Event activity' && (
                <section className="panel">
                  <div className="panel-heading">
                    <div className="filter-tabs">
                      {['all', 'delivered', 'retrying', 'failed'].map((f) => (
                        <button
                          key={f}
                          className={filter === f ? 'selected' : ''}
                          onClick={() => setFilter(f)}
                        >
                          {f === 'all' ? 'All events' : f}
                          <span>{f === 'all' ? state.total_events : (state.counts[f] ?? 0)}</span>
                        </button>
                      ))}
                    </div>
                    <button
                      className="button primary small"
                      disabled={!!busy || offline}
                      onClick={() => void runContact()}
                    >
                      <Plus size={15} />
                      Create sample contact
                    </button>
                  </div>
                  {renderEventTable(
                    state.events.filter((e) => filter === 'all' || e.status === filter),
                  )}
                  <div className="panel-foot">
                    Showing latest 100 events · Select a row for payload, HTTP results, and replay.
                  </div>
                </section>
              )}

              {page === 'Field mapping' && mapping && (
                <>
                  <div className="mapping-layout">
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Contact → Customer</h2>
                          <p>Required fields are validated before delivery.</p>
                        </div>
                        <GitBranch size={20} />
                      </div>
                      <div className="mapping-head">
                        <span>CRM SOURCE FIELD</span>
                        <span />
                        <span>SUPPORT DESTINATION</span>
                      </div>
                      {(Object.keys(mapping) as (keyof Mapping)[]).map((field) => (
                        <div className="mapping-row" key={field}>
                          <label className="sr-only" htmlFor={`map-${field}`}>
                            CRM source for {field}
                          </label>
                          <select
                            id={`map-${field}`}
                            value={mapping[field]}
                            onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
                          >
                            {(field === 'name'
                              ? ['full_name', 'first_name', 'last_name', 'company']
                              : field === 'organization'
                                ? ['company', 'full_name']
                                : field === 'email'
                                  ? ['email']
                                  : ['plan']
                            ).map((v) => (
                              <option key={v} value={v}>
                                {v}
                              </option>
                            ))}
                          </select>
                          <ArrowRight size={17} />
                          <div className="destination-field">
                            <Code2 size={15} />
                            <code>{field}</code>
                            <span>required</span>
                          </div>
                        </div>
                      ))}
                      <div className="mapping-actions">
                        <span>
                          <ShieldCheck size={15} />
                          Validated on the server
                        </span>
                        <button
                          className="button primary"
                          disabled={!!busy || offline}
                          onClick={() => void saveMapping()}
                        >
                          Save mapping
                          <Check size={16} />
                        </button>
                      </div>
                    </section>
                    <section className="panel preview-panel">
                      <span className="eyebrow">TRANSFORM PREVIEW</span>
                      <h2>One record, translated.</h2>
                      <p>Preview uses your unsaved selections. Save before sending new events.</p>
                      <pre>
                        {JSON.stringify(
                          {
                            name: previewValue(mapping.name),
                            email: previewValue(mapping.email),
                            organization: previewValue(mapping.organization),
                            tier: previewValue(mapping.tier),
                          },
                          null,
                          2,
                        )}
                      </pre>
                      <div className="info-note">
                        <CircleHelp size={18} />
                        <span>
                          <code>full_name</code> combines first and last name. Source ID and version
                          are preserved automatically.
                        </span>
                      </div>
                    </section>
                  </div>
                  <div className="info-strip">
                    <GitBranch size={18} />
                    <span>
                      Mappings are snapshotted per event for reproducible retries. After saving, run
                      a sync to apply the new mapping to existing customers.
                    </span>
                    <button
                      className="text-button"
                      disabled={!!busy}
                      onClick={() =>
                        void action(
                          'sync',
                          () => api('/api/sync', 'POST'),
                          'Existing contacts queued for synchronization.',
                        )
                      }
                    >
                      Run sync
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </>
              )}

              {page === 'Setup wizard' && (
                <div className="wizard-layout">
                  <aside className="wizard-steps">
                    {[
                      'Configure credentials',
                      'Test connections',
                      'Review field mapping',
                      'Verify & launch',
                    ].map((label, i) => (
                      <button
                        key={label}
                        className={step === i ? 'current' : ''}
                        onClick={() => setStep(i)}
                      >
                        <span>{i < step ? <Check size={16} /> : `0${i + 1}`}</span>
                        <div>
                          {label}
                          <small>
                            {
                              [
                                'Local API access keys',
                                'Real HTTP health checks',
                                'CRM fields → Support fields',
                                'Your first signed delivery',
                              ][i]
                            }
                          </small>
                        </div>
                      </button>
                    ))}
                    <div className="wizard-note">
                      <ShieldCheck size={24} />
                      <p>Everything stays local.</p>
                      <small>
                        Demo credentials and synthetic records. No external SaaS account required.
                      </small>
                    </div>
                  </aside>
                  <section className="panel wizard-content">
                    <span className="eyebrow">STEP 0{step + 1} / 04</span>
                    <h2>
                      {
                        [
                          'Give your integration access.',
                          'Check the connection.',
                          'Agree on the data contract.',
                          'Let’s make the first handoff.',
                        ][step]
                      }
                    </h2>
                    <p>
                      {
                        [
                          'These demo keys authenticate real API calls to the two fictional SaaS systems. Changing a key lets you practice authentication failures.',
                          'Each check sends an authenticated HTTP request to its system. Results below come directly from the API.',
                          'These four fields turn a CRM contact into a Support customer. You can customize the transform in Field mapping.',
                          'Create a synthetic contact. The CRM queues an event, signs it, and delivers it to Support. Complete setup after a successful delivery.',
                        ][step]
                      }
                    </p>
                    {step === 0 && (
                      <>
                        <label className="form-label" htmlFor="crm-token">
                          19-AI-89 CRM API key
                        </label>
                        <input
                          id="crm-token"
                          autoComplete="off"
                          value={tokens.crm_token}
                          onChange={(e) => setTokens({ ...tokens, crm_token: e.target.value })}
                        />
                        <label className="form-label" htmlFor="support-token">
                          19-AI-89 Support API key
                        </label>
                        <input
                          id="support-token"
                          autoComplete="off"
                          value={tokens.support_token}
                          onChange={(e) => setTokens({ ...tokens, support_token: e.target.value })}
                        />
                        <div className="info-note">
                          <CircleHelp size={18} />
                          <span>
                            Local defaults are prefilled. Custom server keys must match your
                            environment configuration.
                          </span>
                        </div>
                      </>
                    )}
                    {step === 1 && (
                      <>
                        <div className="connection-tests">
                          {(['crm', 'support'] as const).map((s) => (
                            <div key={s}>
                              <span className={`app-icon ${s}`}>
                                <Icon icon={s === 'crm' ? Layers3 : ArrowDownLeft} size={22} />
                              </span>
                              <div>
                                <strong>19-AI-89 {s === 'crm' ? 'CRM' : 'Support'}</strong>
                                <small>
                                  {connection
                                    ? `HTTP ${connection[s].code ?? 'unreachable'}${connection[s].latency_ms !== undefined ? ` · ${connection[s].latency_ms}ms` : ''}`
                                    : 'Not tested yet'}
                                </small>
                              </div>
                              {connection && (
                                <Badge status={connection[s].ok ? 'connected' : 'failed'} />
                              )}
                            </div>
                          ))}
                        </div>
                        <button
                          className="button"
                          disabled={!!busy}
                          onClick={() =>
                            void action(
                              'test',
                              async () => {
                                const r = await api<State['connection_test']>(
                                  '/api/connections/test',
                                  'POST',
                                )
                                if (!r?.crm.ok || !r?.support.ok)
                                  throw new Error(
                                    'A connection test failed. Check the API keys or clear active failure scenarios.',
                                  )
                              },
                              'Both API connections passed.',
                            )
                          }
                        >
                          <RefreshCw size={15} className={busy === 'test' ? 'spin' : ''} />
                          Test both connections
                        </button>
                      </>
                    )}
                    {step === 2 && (
                      <>
                        <div className="mapping-summary">
                          {Object.entries(state.mapping).map(([target, source]) => (
                            <div key={target}>
                              <code>{source}</code>
                              <ArrowRight size={16} />
                              <code>{target}</code>
                              <CheckCircle2 size={16} />
                            </div>
                          ))}
                        </div>
                        <button className="text-button" onClick={() => setPage('Field mapping')}>
                          Customize field mapping
                          <ArrowUpRight size={15} />
                        </button>
                      </>
                    )}
                    {step === 3 && (
                      <>
                        <div className="verification-box">
                          <span className={delivered ? 'verified-icon' : 'waiting-icon'}>
                            {delivered ? <ShieldCheck size={30} /> : <Webhook size={30} />}
                          </span>
                          <h3>
                            {delivered
                              ? 'Signed delivery verified.'
                              : 'Ready for your first delivery.'}
                          </h3>
                          <p>
                            {delivered
                              ? `${delivered} event${delivered === 1 ? '' : 's'} delivered · ${state.customers.length} Support customer records`
                              : 'Your first event will prove the complete path.'}
                          </p>
                          <button
                            className="button"
                            disabled={!!busy}
                            onClick={() => void runContact()}
                          >
                            <Plus size={15} />
                            Create test contact
                          </button>
                        </div>
                      </>
                    )}
                    <div className="wizard-footer">
                      <button
                        className="text-button"
                        disabled={step === 0 || !!busy}
                        onClick={() => setStep(step - 1)}
                      >
                        Back
                      </button>
                      <button
                        className="button primary"
                        disabled={
                          !!busy ||
                          (step === 1 && !configured) ||
                          (step === 3 && (!delivered || !configured))
                        }
                        onClick={async () => {
                          if (step === 0) {
                            if (
                              await action(
                                'config',
                                () => api('/api/configuration', 'PUT', tokens),
                                'Credentials saved locally.',
                              )
                            )
                              setStep(1)
                          } else if (step < 3) setStep(step + 1)
                          else if (
                            await action(
                              'complete',
                              () => api('/api/setup/complete', 'POST'),
                              'Implementation complete. Your customer handoff is live.',
                            )
                          )
                            setPage('Overview')
                        }}
                      >
                        {step === 3 ? 'Complete implementation' : 'Continue'}
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {page === 'Failure lab' && (
                <>
                  <div className={`lab-status ${state.failure !== 'none' ? 'active-failure' : ''}`}>
                    <FlaskConical size={22} />
                    <div>
                      <strong>
                        {state.failure === 'none'
                          ? 'Your environment is healthy.'
                          : `Active scenario: ${state.failure.replaceAll('_', ' ')}`}
                      </strong>
                      <p>
                        {state.failure === 'none'
                          ? 'Choose a scenario below, then create a contact to see what happens.'
                          : 'The scenario persists until you restore services. Queued events retain their original payload.'}
                      </p>
                    </div>
                    <button
                      className="button"
                      disabled={!!busy}
                      onClick={() =>
                        void action(
                          'restore',
                          () => api('/api/lab/failure', 'PUT', { scenario: 'none' }),
                          'Services restored. Retry a failed event, or create a fresh event for invalid payloads.',
                        )
                      }
                    >
                      Restore services
                      <RefreshCw size={15} />
                    </button>
                  </div>
                  <div className="scenario-grid">
                    {[
                      {
                        key: 'expired_credentials',
                        icon: Unplug,
                        code: '401',
                        title: 'Expired credentials',
                        text: 'Revoke Support access. The signed event arrives, but the downstream API rejects authentication.',
                        recovery: 'Restore services, then replay the failed event.',
                      },
                      {
                        key: 'invalid_payload',
                        icon: Code2,
                        code: '422',
                        title: 'Invalid payload',
                        text: 'Inject an invalid email into new CRM events. The signature passes; schema validation rejects the payload.',
                        recovery: 'Restore services, then sync to send a corrected event.',
                      },
                      {
                        key: 'unavailable_service',
                        icon: Activity,
                        code: '503',
                        title: 'Service unavailable',
                        text: 'Make Support return 503. Watch the worker retry with exponential backoff and a four-attempt limit.',
                        recovery: 'Restore before retries finish, or replay a failed event.',
                      },
                    ].map((s) => (
                      <section
                        key={s.key}
                        className={`panel scenario-card ${state.failure === s.key ? 'chosen' : ''}`}
                      >
                        <div className="scenario-top">
                          <span className="scenario-icon">
                            <Icon icon={s.icon} size={23} />
                          </span>
                          <code>HTTP {s.code}</code>
                        </div>
                        <h2>{s.title}</h2>
                        <p>{s.text}</p>
                        <div className="recovery">
                          <span>RECOVERY PATH</span>
                          <p>{s.recovery}</p>
                        </div>
                        <button
                          className="button"
                          disabled={!!busy || state.failure === s.key}
                          onClick={() =>
                            void action(
                              'failure',
                              () => api('/api/lab/failure', 'PUT', { scenario: s.key }),
                              `${s.title} activated. Create a contact to exercise it.`,
                            )
                          }
                        >
                          <Play size={14} />
                          {state.failure === s.key ? 'Scenario active' : 'Activate scenario'}
                        </button>
                      </section>
                    ))}
                  </div>
                  <div className="lab-next">
                    <div>
                      <h2>Put the scenario to work.</h2>
                      <p>Create a contact, then open its event to inspect the actual response.</p>
                    </div>
                    <button
                      className="button primary"
                      disabled={!!busy}
                      onClick={async () => {
                        if (await runContact()) setPage('Event activity')
                      }}
                    >
                      <Plus size={16} />
                      Create sample contact
                    </button>
                  </div>
                  <section className="panel retry-policy">
                    <Clock3 size={21} />
                    <div>
                      <h2>A predictable retry policy</h2>
                      <p>
                        Network errors, HTTP 429, and 5xx responses retry after 2, 4, and 8 seconds.
                        Schema and authentication failures go directly to the failed queue. Every
                        attempt is stored in SQLite.
                      </p>
                    </div>
                  </section>
                </>
              )}

              {page === 'Playbook' && (
                <div className="playbook-layout">
                  <section className="panel playbook">
                    <div className="eyebrow">THE 5-MINUTE DEMO</div>
                    <h2>From onboarding to recovery.</h2>
                    {[
                      [
                        'Connect',
                        'Open Setup wizard. Save the demo keys and test both API connections. Explain that the test uses authenticated HTTP calls, not preset UI states.',
                      ],
                      [
                        'Map',
                        'Review full_name → name, email → email, company → organization, and plan → tier. Create a test contact and verify the Support record.',
                      ],
                      [
                        'Trace',
                        'Open Event activity. Inspect a signed event payload and its HTTP attempt. Replay it and confirm the customer count stays the same.',
                      ],
                      [
                        'Break',
                        'Activate Service unavailable in Failure lab. Create a contact. Watch the delivery retry, then restore services and observe recovery.',
                      ],
                      [
                        'Recover',
                        'Try Invalid payload. Inspect the 422, restore services, and run sync to publish a corrected event. The original failure remains as evidence.',
                      ],
                    ].map(([title, text], i) => (
                      <div className="playbook-step" key={title}>
                        <span>0{i + 1}</span>
                        <div>
                          <h3>{title}</h3>
                          <p>{text}</p>
                        </div>
                      </div>
                    ))}
                    <button
                      className="button primary"
                      onClick={() => {
                        setStep(0)
                        setPage('Setup wizard')
                      }}
                    >
                      Start the walkthrough
                      <ArrowRight size={16} />
                    </button>
                  </section>
                  <div>
                    <section className="panel technical-note">
                      <ShieldCheck size={27} />
                      <h2>Real integration mechanics</h2>
                      <p>
                        React + TypeScript dashboard. FastAPI APIs. SQLite outbox, inbox, customer
                        records, and delivery history.
                      </p>
                      <p>
                        HMAC-SHA256 signatures cover the timestamp and raw bytes. A five-minute
                        verification window prevents stale deliveries. Duplicate event IDs and
                        idempotency keys prevent repeat writes.
                      </p>
                      <a className="text-button" href="/docs" target="_blank" rel="noreferrer">
                        Explore the API
                        <ExternalLink size={14} />
                      </a>
                    </section>
                    <div className="info-note">
                      <BookOpen size={19} />
                      <span>
                        Repository documentation includes the architecture, integration tests, API
                        examples, and a troubleshooting guide in <code>docs/</code>.
                      </span>
                    </div>
                  </div>
                </div>
              )}
              <footer className="page-footer">
                <span>
                  <Orbit size={14} />
                  Built to connect. Designed to learn.
                </span>
                <span>
                  LaunchPad <span className="footer-dot">/</span> SaaS implementation sandbox
                </span>
              </footer>
            </>
          )}
        </main>
      </div>
      {notice && (
        <div role="status" className={`toast ${notice.error ? 'error' : ''}`}>
          {notice.error ? <CircleHelp size={19} /> : <CheckCircle2 size={19} />}
          <span>{notice.message}</span>
          <button aria-label="Dismiss notification" onClick={() => setNotice(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      {busy && (
        <div className="working" aria-live="polite">
          <Loader2 size={14} className="spin" />
          Request in progress
        </div>
      )}
      {selected && (
        <div className="drawer-overlay" onClick={() => setSelected(null)}>
          <section
            className="event-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Event details"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key !== 'Tab') return
              const controls = Array.from(
                e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
              )
              const first = controls[0]
              const last = controls[controls.length - 1]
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
              <span className="eyebrow">DELIVERY INSPECTOR</span>
              <button
                className="icon-button"
                autoFocus
                aria-label="Close event details"
                onClick={() => setSelected(null)}
              >
                <X size={21} />
              </button>
            </div>
            {detail && detail.id === selected ? (
              <>
                <h2>contact.upserted</h2>
                <p className="mono event-id">{detail.id}</p>
                <div className="drawer-status">
                  <Badge status={detail.status} />
                  <span>
                    {detail.attempts} delivery attempt{detail.attempts === 1 ? '' : 's'}
                  </span>
                </div>
                {detail.last_error && (
                  <div className="alert error detail-error">{detail.last_error}</div>
                )}
                <h3>Attempt history</h3>
                {detail.attempt_log.map((a, i) => (
                  <div className="attempt" key={a.id}>
                    <span className={`attempt-dot ${a.error ? 'bad' : ''}`} />
                    <div>
                      <strong>
                        Attempt {i + 1}
                        <span className="mono">HTTP {a.status_code ?? 'network error'}</span>
                      </strong>
                      <small>
                        {date(a.time)} · {a.duration_ms}ms
                      </small>
                      {a.error && <p>{a.error}</p>}
                    </div>
                  </div>
                ))}
                {!detail.attempt_log.length && (
                  <p className="muted">Queued. The worker will pick this up shortly.</p>
                )}
                <h3>Immutable event payload</h3>
                <pre>{JSON.stringify(detail.payload, null, 2)}</pre>
                <div className="info-note">
                  <ShieldCheck size={18} />
                  <span>
                    Replays keep the event ID and payload, with a fresh timestamp and signature. A
                    processed ID returns duplicate without another write.
                  </span>
                </div>
                <button
                  className="button primary replay-button"
                  disabled={!!busy || offline}
                  onClick={() => void replay(detail.id)}
                >
                  <RefreshCw size={16} />
                  Replay event
                </button>
              </>
            ) : (
              <div className="empty">
                <Loader2 className="spin" />
                Loading event…
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function Metric({
  label,
  value,
  icon,
  foot,
  warning = false,
}: {
  label: string
  value: string
  icon: LucideIcon
  foot: string
  warning?: boolean
}) {
  return (
    <section className={`metric ${warning ? 'warning' : ''}`}>
      <div>
        <span>{label}</span>
        <Icon icon={icon} size={18} />
      </div>
      <strong>{value}</strong>
      <small>
        <span className="metric-dot" />
        {foot}
      </small>
    </section>
  )
}
function System({
  name,
  caption,
  kind,
  connected,
}: {
  name: string
  caption: string
  kind: string
  connected: boolean
}) {
  return (
    <div className="system">
      <span className={`app-icon ${kind}`}>
        <Icon icon={kind === 'crm' ? Layers3 : ArrowDownLeft} size={25} />
      </span>
      <strong>{name}</strong>
      <small>{caption}</small>
      <span className="system-status">
        <span />
        {connected ? 'Connection verified' : 'Ready to connect'}
      </span>
    </div>
  )
}
function Checklist({
  done,
  label,
  caption,
  onClick,
}: {
  done: boolean
  label: string
  caption: string
  onClick: () => void
}) {
  return (
    <button className="checklist-item" onClick={onClick}>
      {done ? <CheckCircle2 className="checked" size={19} /> : <Circle size={19} />}
      <span>
        {label}
        <small>{caption}</small>
      </span>
      <ChevronRight size={14} />
    </button>
  )
}
function previewValue(field: string) {
  return (
    {
      full_name: 'Maya Chen',
      first_name: 'Maya',
      last_name: 'Chen',
      email: 'maya@customer.example',
      company: 'Example Customer',
      plan: 'growth',
    } as Record<string, string>
  )[field]
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
