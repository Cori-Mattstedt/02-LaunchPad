import { Activity } from 'lucide-react'

export type WorkerReport = {
  status: string
  alive: boolean
  last_error: string | null
  heartbeat_at: number | null
}

export function WorkerHealthNotice({ report }: { report?: WorkerReport }) {
  if (report?.status === 'healthy') return null
  return (
    <div className="alert worker-alert" role="status">
      <Activity size={20} />
      <span>
        <strong>Delivery worker: {report?.status ?? 'unknown'}.</strong>{' '}
        {!report
          ? 'Restart the backend to load health reporting.'
          : (report.last_error ??
            'Check /api/health and the backend terminal before continuing.')}{' '}
        {report?.heartbeat_at
          ? `Last heartbeat ${new Date(report.heartbeat_at * 1000).toLocaleTimeString()}.`
          : 'No heartbeat received.'}
      </span>
    </div>
  )
}
