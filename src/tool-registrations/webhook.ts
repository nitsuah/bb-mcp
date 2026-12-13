/** Registrations for the webhook subscription tools, in the order tool-registrations/index.ts lists them. */

import type { ToolRegistration } from "./types.js";
import {
  ListWebhookSubscriptionsInput,
  listWebhookSubscriptionsHandler,
  listWebhookSubscriptionsSchema,
  GetWebhookSubscriptionInput,
  getWebhookSubscriptionHandler,
  getWebhookSubscriptionSchema,
  CreateWebhookSubscriptionInput,
  createWebhookSubscriptionHandler,
  createWebhookSubscriptionSchema,
  UpdateWebhookSubscriptionInput,
  updateWebhookSubscriptionHandler,
  updateWebhookSubscriptionSchema,
  DeleteWebhookSubscriptionInput,
  deleteWebhookSubscriptionHandler,
  deleteWebhookSubscriptionSchema,
} from "../tools/webhook-tools.js";

export const WEBHOOK_TOOL_REGISTRATIONS: ToolRegistration[] = [
  {
    name: listWebhookSubscriptionsSchema.name,
    description: listWebhookSubscriptionsSchema.description,
    inputSchema: ListWebhookSubscriptionsInput.shape,
    handler: (args: unknown) =>
      listWebhookSubscriptionsHandler(
        args as Parameters<typeof listWebhookSubscriptionsHandler>[0],
      ),
  },
  {
    name: getWebhookSubscriptionSchema.name,
    description: getWebhookSubscriptionSchema.description,
    inputSchema: GetWebhookSubscriptionInput.shape,
    handler: (args: unknown) =>
      getWebhookSubscriptionHandler(
        args as Parameters<typeof getWebhookSubscriptionHandler>[0],
      ),
  },
  {
    name: createWebhookSubscriptionSchema.name,
    description: createWebhookSubscriptionSchema.description,
    inputSchema: CreateWebhookSubscriptionInput.shape,
    handler: (args: unknown) =>
      createWebhookSubscriptionHandler(
        args as Parameters<typeof createWebhookSubscriptionHandler>[0],
      ),
  },
  {
    name: updateWebhookSubscriptionSchema.name,
    description: updateWebhookSubscriptionSchema.description,
    inputSchema: UpdateWebhookSubscriptionInput.shape,
    handler: (args: unknown) =>
      updateWebhookSubscriptionHandler(
        args as Parameters<typeof updateWebhookSubscriptionHandler>[0],
      ),
  },
  {
    name: deleteWebhookSubscriptionSchema.name,
    description: deleteWebhookSubscriptionSchema.description,
    inputSchema: DeleteWebhookSubscriptionInput.shape,
    handler: (args: unknown) =>
      deleteWebhookSubscriptionHandler(
        args as Parameters<typeof deleteWebhookSubscriptionHandler>[0],
      ),
  },
];
