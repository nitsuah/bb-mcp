/**
 * Webhook subscription delete tool.
 * Requires role=admin and ferpa_authorized=true.
 */

import { z } from "zod";
import { bbClient } from "../bb-client.js";
import { checkAuthorization, parseIdentity } from "../auth.js";
import { CALLER_IDENTITY_DESCRIPTION } from "../caller-identity-schema.js";
import { withMetrics } from "../metrics.js";

export const DeleteWebhookSubscriptionInput = z.object({
  caller_identity: z.unknown(),
  subscriptionId: z.string(),
});

export const deleteWebhookSubscriptionHandler = withMetrics(
  "delete_webhook_subscription",
  async (args: z.infer<typeof DeleteWebhookSubscriptionInput>) => {
    const identity = parseIdentity(args.caller_identity);
    checkAuthorization({
      identity,
      toolName: "delete_webhook_subscription",
    });

    try {
      await bbClient.delete(
        `/webhooks/subscriptions/${encodeURIComponent(args.subscriptionId)}`,
      );

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                subscriptionId: args.subscriptionId,
                message: "Webhook subscription deleted",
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
                  "Failed to delete webhook subscription. Endpoint might not be available.",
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

export const deleteWebhookSubscriptionSchema = {
  name: "delete_webhook_subscription",
  description:
    "Deletes a webhook subscription. Requires admin role and FERPA authorization.",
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
