import { integrationEnabled, prepareDatabase } from "./harness.ts";

export default async function setup() {
  if (integrationEnabled) {
    await prepareDatabase();
  }
}
