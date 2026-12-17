/**
 * Webhook subscription create tool.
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

export const CreateWebhookSubscriptionInput = z.object({
  caller_identity: z.unknown(),
  url: z.string().url(),
  description: z.string().optional(),
  eventTypes: z.array(z.string()).min(1),
  format: z.enum(["JSON", "XML"]).default("JSON"),
});

export const createWebhookSubscriptionHandler = withMetrics(
  "create_webhook_subscription",
  async (args: z.infer<typeof CreateWebhookSubscriptionInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "create_webhook_subscription",
    });

    try {
      const res = await bbClient.post<BbWebhookSubscription>(
        `/webhooks/subscriptions`,
        {
          url: args.url,
          description: args.description,
          eventTypes: args.eventTypes,
          format: args.format,
          active: true,
        },
      );

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                subscription: {
                  id: res.data.id,
                  url: res.data.url,
                  description: res.data.description,
                  eventTypes: res.data.eventTypes,
                  format: res.data.format,
                  active: res.data.active,
                  createdDate: res.data.createdDate,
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
                  "Failed to create webhook subscription. Endpoint might not be available.",
                url: args.url,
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

export const createWebhookSubscriptionSchema = {
  name: "create_webhook_subscription",
  description:
    "Creates a new webhook subscription. Requires admin role and FERPA authorization.",
  inputSchema: {
    type: "object",
    properties: {
      caller_identity: {
        type: "object",
        description: CALLER_IDENTITY_DESCRIPTION,
      },
      url: {
        type: "string",
        description: "URL to receive webhook events",
        format: "uri",
      },
      description: {
        type: "string",
        description: "Description of webhook subscription (optional)",
      },
      eventTypes: {
        type: "array",
        items: { type: "string" },
        description: "List of event types to subscribe to",
        minItems: 1,
      },
      format: {
        type: "string",
        enum: ["JSON", "XML"],
        description: "Format of webhook payload",
        default: "JSON",
      },
    },
    required: ["caller_identity", "url", "eventTypes"],
  },
};
