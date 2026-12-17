export const QUEUE_PREFIX = "rm:q";

export const QUEUE_NAMES = {
  notifyEmail: "notify.email",
  maintenance: "maintenance",
  scrapeMerchant: "scrape.merchant",
  scrapeDeals: "scrape.deals",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];
