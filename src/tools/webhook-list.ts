/**
 * Webhook subscription list tool.
 * Requires role=admin and ferpa_authorized=true.
 */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import { checkAuthorization, parseIdentity } from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";

interface BbWebhookSubscription {
  id: string;
  url: string;
  description?: string;
  eventTypes: string[];
  format: string;
  active: boolean;
  createdDate: string;
  modifiedDate?: string;
}

export const ListWebhookSubscriptionsInput = z.object({
  caller_identity: z.unknown(),
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
});

export const listWebhookSubscriptionsHandler = withMetrics(
  "list_webhook_subscriptions",
  async (args: z.infer<typeof ListWebhookSubscriptionsInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "list_webhook_subscriptions",
    });

    try {
      const res = await bbClient.get<{ results: BbWebhookSubscription[] }>(
        `/webhooks/subscriptions`,
        {
          params: {
            limit: args.limit,
            offset: args.offset,
          },
        },
      );

      const subscriptions = (res.data.results ?? []).map(
        (sub: BbWebhookSubscription) => ({
          id: sub.id,
          url: sub.url,
          description: sub.description,
          eventTypes: sub.eventTypes,
          format: sub.format,
          active: sub.active,
          createdDate: sub.createdDate,
          modifiedDate: sub.modifiedDate,
        }),
      );

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                subscriptions,
                limit: args.limit,
                offset: args.offset,
                count: subscriptions.length,
              },
              null,
              2,
            ),
          },
        ],
      };
    } catch {
      // Webhook endpoint might not be available on all Blackboard instances
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                subscriptions: [],
                limit: args.limit,
                offset: args.offset,
                count: 0,
                note: "Webhook subscription endpoint not available on Blackboard instance. Check if webhooks feature is enabled.",
              },
              null,
              2,
            ),
          },
        ],
      };
    }
  },
);

export const listWebhookSubscriptionsSchema = {
  name: "list_webhook_subscriptions",
  description:
    "Returns all webhook subscriptions. Requires admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      limit: {
        type: "number",
        description: "Max results (1-100)",
        default: 50,
      },
      offset: { type: "number", description: "Pagination offset", default: 0 },
    },
    required: ["caller_identity"],
  },
};
