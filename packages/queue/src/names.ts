export const QUEUE_PREFIX = "rm:q";

export const QUEUE_NAMES = {
  notifyEmail: "notify.email",
  maintenance: "maintenance",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];
