/**
 * Webhook subscription get tool.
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

export const GetWebhookSubscriptionInput = z.object({
  caller_identity: z.unknown(),
  subscriptionId: z.string(),
});

export const getWebhookSubscriptionHandler = withMetrics(
  "get_webhook_subscription",
  async (args: z.infer<typeof GetWebhookSubscriptionInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "get_webhook_subscription",
    });

    try {
      const res = await bbClient.get<BbWebhookSubscription>(
        `/webhooks/subscriptions/${encodeURIComponent(args.subscriptionId)}`,
      );

      const sub = res.data;

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                subscription: {
                  id: sub.id,
                  url: sub.url,
                  description: sub.description,
                  eventTypes: sub.eventTypes,
                  format: sub.format,
                  active: sub.active,
                  createdDate: sub.createdDate,
                  modifiedDate: sub.modifiedDate,
                },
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
                error:
                  "Webhook subscription not found or endpoint not available",
                subscriptionId: args.subscriptionId,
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

export const getWebhookSubscriptionSchema = {
  name: "get_webhook_subscription",
  description:
    "Returns a single webhook subscription by ID. Requires admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      subscriptionId: {
        type: "string",
        description: "Webhook subscription ID",
      },
    },
    required: ["caller_identity", "subscriptionId"],
  },
};
