import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { WorkerHealthNotice } from './WorkerHealthNotice'

afterEach(cleanup)

it('shows stopped-worker health even when the API itself is responding', () => {
  render(
    <WorkerHealthNotice
      report={{ status: 'stopped', alive: false, last_error: null, heartbeat_at: null }}
    />,
  )
  expect(screen.getByRole('status').textContent).toContain('Delivery worker: stopped')
})

it('removes the warning when the worker recovers', () => {
  const { rerender } = render(
    <WorkerHealthNotice
      report={{ status: 'recovering', alive: true, last_error: 'Storage fault', heartbeat_at: 123 }}
    />,
  )
  expect(screen.getByRole('status').textContent).toContain('Storage fault')
  rerender(
    <WorkerHealthNotice
      report={{ status: 'healthy', alive: true, last_error: 'Storage fault', heartbeat_at: 124 }}
    />,
  )
  expect(screen.queryByRole('status')).toBeNull()
})

it('asks for a backend restart when an older server omits health fields', () => {
  render(<WorkerHealthNotice />)
  expect(screen.getByRole('status').textContent).toContain('Restart the backend')
})
