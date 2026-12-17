import { createDb } from "@redmarket/db";
import {
  applyDuplicates,
  findDuplicatePairs,
  listDuplicates,
  releaseDuplicate,
} from "./duplicates.ts";
import { log } from "./run/log.ts";

const [command, slug] = process.argv.slice(2).filter((arg) => arg !== "--");
const { db, close } = createDb("scraper", process.env, { applicationName: "redmarket-duplicates" });
try {
  if (command === "check") {
    console.info(JSON.stringify(await findDuplicatePairs(db)));
  } else if (command === "apply") {
    console.info(JSON.stringify(await applyDuplicates(db, log)));
  } else if (command === "list") {
    console.info(JSON.stringify(await listDuplicates(db)));
  } else if (command === "restore" && slug) {
    const done = await releaseDuplicate(db, slug, log);
    console.info(done ? `${slug} : doublon levé` : `${slug} : marchand inconnu`);
    if (!done) process.exitCode = 1;
  } else {
    console.error("usage : duplicates <check|apply|list|restore <marchand>>");
    process.exitCode = 2;
  }
} finally {
  await close();
}
