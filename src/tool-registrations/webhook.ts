/**
 * Webhook tool registrations.
 * Extracted from src/index.ts to reduce file size.
 */

import { ToolRegistration } from "./types.js";
import {
  listWebhookSubscriptionsSchema,
  listWebhookSubscriptionsHandler,
  ListWebhookSubscriptionsInput,
  getWebhookSubscriptionSchema,
  getWebhookSubscriptionHandler,
  GetWebhookSubscriptionInput,
  createWebhookSubscriptionSchema,
  createWebhookSubscriptionHandler,
  CreateWebhookSubscriptionInput,
  updateWebhookSubscriptionSchema,
  updateWebhookSubscriptionHandler,
  UpdateWebhookSubscriptionInput,
  deleteWebhookSubscriptionSchema,
  deleteWebhookSubscriptionHandler,
  DeleteWebhookSubscriptionInput,
} from "../tools/webhook-tools.js";

export const WEBHOOK_TOOL_REGISTRATIONS: ToolRegistration[] = [
  {
    name: listWebhookSubscriptionsSchema.name,
    description:
      "Lists webhook subscriptions. Requires admin role and FERPA authorization.",
    inputSchema: ListWebhookSubscriptionsInput.shape,
    handler: (args: unknown) =>
      listWebhookSubscriptionsHandler(
        args as Parameters<typeof listWebhookSubscriptionsHandler>[0],
      ),
  },
  {
    name: getWebhookSubscriptionSchema.name,
    description:
      "Returns a single webhook subscription by ID. Requires admin role and FERPA authorization.",
    inputSchema: GetWebhookSubscriptionInput.shape,
    handler: (args: unknown) =>
      getWebhookSubscriptionHandler(
        args as Parameters<typeof getWebhookSubscriptionHandler>[0],
      ),
  },
  {
    name: createWebhookSubscriptionSchema.name,
    description:
      "Creates a new webhook subscription. Requires admin role and FERPA authorization.",
    inputSchema: CreateWebhookSubscriptionInput.shape,
    handler: (args: unknown) =>
      createWebhookSubscriptionHandler(
        args as Parameters<typeof createWebhookSubscriptionHandler>[0],
      ),
  },
  {
    name: updateWebhookSubscriptionSchema.name,
    description:
      "Updates an existing webhook subscription. Requires admin role and FERPA authorization.",
    inputSchema: UpdateWebhookSubscriptionInput.shape,
    handler: (args: unknown) =>
      updateWebhookSubscriptionHandler(
        args as Parameters<typeof updateWebhookSubscriptionHandler>[0],
      ),
  },
  {
    name: deleteWebhookSubscriptionSchema.name,
    description:
      "Deletes a webhook subscription. Requires admin role and FERPA authorization.",
    inputSchema: DeleteWebhookSubscriptionInput.shape,
    handler: (args: unknown) =>
      deleteWebhookSubscriptionHandler(
        args as Parameters<typeof deleteWebhookSubscriptionHandler>[0],
      ),
  },
];
