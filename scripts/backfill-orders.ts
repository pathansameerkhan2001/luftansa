/**
 * Order-management backfill (see src/lib/orders/backfill.ts).
 *
 *   npm run orders:backfill                          # dry run (default): reads only, prints what would change
 *   npm run orders:backfill -- --apply --confirm-production-write --actor <admin-email>
 *                                                    # writes to PRODUCTION; actor must be in ADMIN_EMAILS
 *
 * Writing requires --apply AND --confirm-production-write AND an allow-listed
 * actor, all checked before any AWS client exists. In a dry run every command
 * other than GetItem and Query is rejected before it reaches AWS.
 * Do not run --apply without the owner's approval.
 */
import fs from "node:fs";
import path from "node:path";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { AuditService } from "../src/lib/db/audit";
import { Repository } from "../src/lib/db/repository";
import { resolveImportMode } from "../src/lib/catalogue/import-catalogue";
import { backfillOrders, type BackfillReport } from "../src/lib/orders/backfill";

function loadEnvLocal() {
  const file = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

type Sender = Pick<DynamoDBDocumentClient, "send">;

/** Rejects every command that could write. Used for dry runs. */
function readOnly(client: DynamoDBDocumentClient): Sender {
  return {
    send: ((command: unknown) => {
      if (command instanceof GetCommand || command instanceof QueryCommand) return client.send(command as never);
      const name = (command as { constructor?: { name?: string } })?.constructor?.name ?? "unknown";
      return Promise.reject(new Error(`Dry run: blocked non-read command ${name}`));
    }) as Sender["send"],
  };
}

function print(report: BackfillReport) {
  const verb = report.apply ? "Updated" : "Would update";
  console.log(`\nOrders scanned: ${report.ordersScanned}`);
  console.log(`${verb} orders: ${report.ordersToUpdate.length}${report.ordersToUpdate.length ? ` (${report.ordersToUpdate.join(", ")})` : ""}`);
  console.log(`${report.apply ? "Created" : "Would create"} customer order pointers: ${report.pointersToCreate}`);
  console.log(`${report.apply ? "Created" : "Would create"} customer summaries: ${report.customersToCreate}; ${verb.toLowerCase()} ${report.customersToUpdate}`);
  if (report.problems.length) {
    console.log("\nProblems:");
    for (const p of report.problems) console.log(`  ! ${p}`);
  }
}

async function main() {
  loadEnvLocal();
  const decision = resolveImportMode(process.argv.slice(2), process.env.ADMIN_EMAILS?.trim() || process.env.ADMIN_EMAIL?.trim());
  const apply = decision.mode === "apply";
  const config = {
    tableName: process.env.DYNAMODB_TABLE?.trim() || "luftansa-store",
    region: (process.env.DYNAMODB_REGION ?? process.env.AWS_REGION ?? "ap-south-2").trim(),
  };
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: config.region }), {
    marshallOptions: { removeUndefinedValues: true, convertClassInstanceToMap: false },
  });
  const repo = new Repository(apply ? doc : readOnly(doc), config.tableName);

  console.log(apply ? "MODE: APPLY (writes enabled)" : "MODE: DRY RUN (read-only; no writes are possible)");
  console.log(`Table: ${config.tableName} (${config.region})`);
  const report = await backfillOrders(repo, { apply });
  print(report);

  if (!apply) {
    console.log("\nDry run complete. Nothing was written.");
    return;
  }
  await new AuditService(repo).record({
    actorEmail: decision.actor,
    action: "order.backfill",
    targetType: "order",
    summary: `Order backfill: ${report.ordersToUpdate.length} orders, ${report.pointersToCreate} pointers, ${report.customersToCreate} new + ${report.customersToUpdate} updated customers, ${report.problems.length} problems`,
  });
  const verify = await backfillOrders(new Repository(readOnly(doc), config.tableName), { apply: false });
  const clean = verify.ordersToUpdate.length === 0 && verify.pointersToCreate === 0 && verify.customersToCreate + verify.customersToUpdate === 0;
  console.log(clean ? "\nVerification: every order and customer is up to date." : "\nVerification: some items still differ; re-run the backfill.");
}

main().catch((e) => {
  console.error(`\nBackfill failed: ${(e as Error).message}`);
  process.exitCode = 1;
});
