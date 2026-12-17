/**
 * Webhook subscription update tool.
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

export const UpdateWebhookSubscriptionInput = z.object({
  caller_identity: z.unknown(),
  subscriptionId: z.string(),
  url: z.string().url().optional(),
  description: z.string().optional(),
  eventTypes: z.array(z.string()).min(1).optional(),
  format: z.enum(["JSON", "XML"]).optional(),
  active: z.boolean().optional(),
});

export const updateWebhookSubscriptionHandler = withMetrics(
  "update_webhook_subscription",
  async (args: z.infer<typeof UpdateWebhookSubscriptionInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "update_webhook_subscription",
    });

    const updateData: Record<string, unknown> = {};
    if (args.url !== undefined) updateData.url = args.url;
    if (args.description !== undefined)
      updateData.description = args.description;
    if (args.eventTypes !== undefined) updateData.eventTypes = args.eventTypes;
    if (args.format !== undefined) updateData.format = args.format;
    if (args.active !== undefined) updateData.active = args.active;

    if (Object.keys(updateData).length === 0) {
      throw new Error(
        "update_webhook_subscription requires at least one of: url, description, eventTypes, format, active.",
      );
    }

    try {
      const res = await bbClient.patch<BbWebhookSubscription>(
        `/webhooks/subscriptions/${encodeURIComponent(args.subscriptionId)}`,
        updateData,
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
                  modifiedDate: res.data.modifiedDate,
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
                  "Failed to update webhook subscription. Endpoint might not be available.",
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

export const updateWebhookSubscriptionSchema = {
  name: "update_webhook_subscription",
  description:
    "Updates an existing webhook subscription. Requires admin role and FERPA authorization.",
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
      url: {
        type: "string",
        description: "New URL to receive webhook events (optional)",
        format: "uri",
      },
      description: {
        type: "string",
        description: "Description of webhook subscription (optional)",
      },
      eventTypes: {
        type: "array",
        items: { type: "string" },
        description: "List of event types to subscribe to (optional)",
        minItems: 1,
      },
      format: {
        type: "string",
        enum: ["JSON", "XML"],
        description: "Format of webhook payload (optional)",
      },
      active: {
        type: "boolean",
        description: "Whether subscription is active (optional)",
      },
    },
    required: ["caller_identity", "subscriptionId"],
  },
};
