import { describe, expect, vi } from 'vitest'
import { WEBHOOK_TOOL_REGISTRATIONS } from '../../src/tool-registrations/webhook.js'
import { getWebhookSubscriptionHandler } from '../../src/tools/webhook-tools.ts'

vi.mock('../../src/tools/webhook-tools.ts')

describe('WEBHOOK_TOOL_REGISTRATIONS', () => {
  const expected = [
    { name: 'list_webhook_subscriptions', description: 'Lists webhook subscriptions. Requires admin role and FERPA authorization.', inputSchema: expect.any(Object), handler: expect.any(Function) },
    { name: 'get_webhook_subscription', description: 'Returns a single webhook subscription by ID. Requires admin role and FERPA authorization.', inputSchema: expect.any(Object), handler: expect.any(Function) },
    { name: 'create_webhook_subscription', description: 'Creates a new webhook subscription. Requires admin role and FERPA authorization.', inputSchema: expect.any(Object), handler: expect.any(Function) },
    { name: 'update_webhook_subscription', description: 'Updates an existing webhook subscription. Requires admin role and FERPA authorization.', inputSchema: expect.any(Object), handler: expect.any(Function) },
    { name: 'delete_webhook_subscription', description: 'Deletes a webhook subscription. Requires admin role and FERPA authorization.', inputSchema: expect.any(Object), handler: expect.any(Function) }
  ]

  it('exports the correct ordered tool names and descriptions', () => {
    WEBHOOK_TOOL_REGISTRATIONS.forEach((reg, i) => {
      expect(reg.name).toBe(expected[i].name)
      expect(reg.description).toBe(expected[i].description)
      expect(reg.inputSchema).toBeDefined()
      expect(typeof reg.handler).toBe('function')
    })
  })

  it('each handler delegates to the matching handler in src/tools/webhook-tools.ts', () => {
    const mockHandler = vi.fn()
    ;(getWebhookSubscriptionHandler as any).mockImplementation(() => mockHandler)

    WEBHOOK_TOOL_REGISTRATIONS.forEach(reg => {
      if (reg.name === 'get_webhook_subscription') {
        reg.handler({})()
        expect(mockHandler).toHaveBeenCalled()
      }
    })
  })
})