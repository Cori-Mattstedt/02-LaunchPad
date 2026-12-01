import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { ResetDemo } from './ResetDemo'

const preview = {
  token: 'one-use-confirmation',
  managed_contacts: 2,
  managed_events: 5,
  preserved_contacts: 1,
  replacement_contacts: 3,
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

it('requires a scoped preview and exact typed confirmation before resetting', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response(preview))
    .mockResolvedValueOnce(response({ reset: true }))
  vi.stubGlobal('fetch', fetch)
  const onReset = vi.fn().mockResolvedValue(undefined)
  const user = userEvent.setup()
  render(<ResetDemo disabled={false} onOpenChange={vi.fn()} onReset={onReset} />)
  await user.click(screen.getByRole('button', { name: 'Reset Demo' }))
  const input = await screen.findByLabelText('Type RESET DEMO to confirm')
  const confirm = screen.getByRole('button', { name: 'Confirm Reset Demo' }) as HTMLButtonElement
  expect(confirm.disabled).toBe(true)
  expect(screen.getByText(/Manual API records/)).toBeTruthy()
  await user.type(input, 'reset demo')
  expect(confirm.disabled).toBe(true)
  await user.clear(input)
  await user.type(input, 'RESET DEMO')
  expect(confirm.disabled).toBe(false)
  await user.click(confirm)
  await waitFor(() => expect(onReset).toHaveBeenCalledTimes(1))
  expect(fetch.mock.calls[1][0]).toBe('/api/demo/reset')
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    token: preview.token,
    confirmation: 'RESET DEMO',
  })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

it('cancel never sends a reset request', async () => {
  const fetch = vi.fn().mockResolvedValue(response(preview))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(<ResetDemo disabled={false} onOpenChange={vi.fn()} onReset={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: 'Reset Demo' }))
  await screen.findByLabelText('Type RESET DEMO to confirm')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('does not reuse an expired confirmation after a failed reset', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(response(preview))
      .mockResolvedValueOnce(response({ detail: 'Confirmation expired' }, 409)),
  )
  const user = userEvent.setup()
  render(<ResetDemo disabled={false} onOpenChange={vi.fn()} onReset={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: 'Reset Demo' }))
  await user.type(await screen.findByLabelText('Type RESET DEMO to confirm'), 'RESET DEMO')
  await user.click(screen.getByRole('button', { name: 'Confirm Reset Demo' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Confirmation expired')
  expect(
    (screen.getByRole('button', { name: 'Confirm Reset Demo' }) as HTMLButtonElement).disabled,
  ).toBe(true)
})

it('keeps the dialog and cancel locked while the reset is in progress', async () => {
  let finish!: (response: Response) => void
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(response(preview))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve
          }),
      ),
  )
  const user = userEvent.setup()
  render(
    <ResetDemo
      disabled={false}
      onOpenChange={vi.fn()}
      onReset={vi.fn().mockResolvedValue(undefined)}
    />,
  )
  await user.click(screen.getByRole('button', { name: 'Reset Demo' }))
  await user.type(await screen.findByLabelText('Type RESET DEMO to confirm'), 'RESET DEMO')
  await user.click(screen.getByRole('button', { name: 'Confirm Reset Demo' }))
  expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true)
  await user.keyboard('{Escape}')
  expect(screen.getByRole('dialog')).toBeTruthy()
  finish(response({ reset: true }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})
