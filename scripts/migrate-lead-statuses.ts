/**
 * One-off migration after restricting lead statuses to:
 *   LOST, NOT_PICKING_CALL, INTERESTED, CONVERTED, NEW, FOLLOW_UP
 *
 * - Removes `CONTACTED` / `MEETING` / `PROPOSAL` from leads' current status.
 * - Removes those values from `statusHistory` entries.
 *
 * Mapping (lead status + history `from`/`to`):
 *   CONTACTED -> INTERESTED
 *   MEETING   -> FOLLOW_UP
 *   PROPOSAL  -> FOLLOW_UP
 *
 * Idempotent: safe to run more than once.
 *
 * Run: `npx tsx scripts/migrate-lead-statuses.ts` (reads MONGODB_URI from .env).
 */
import mongoose from "mongoose";
import { loadEnvFile } from "node:process";

const REMOVED = ["CONTACTED", "MEETING", "PROPOSAL"] as const;

const MAP: Record<(typeof REMOVED)[number], string> = {
  CONTACTED: "INTERESTED",
  MEETING: "FOLLOW_UP",
  PROPOSAL: "FOLLOW_UP",
};

const KEEP = [
  "LOST",
  "NOT_PICKING_CALL",
  "INTERESTED",
  "CONVERTED",
  "NEW",
  "FOLLOW_UP",
];

interface StatusChange {
  from: string;
  to: string;
  [key: string]: unknown;
}

async function main(): Promise<void> {
  try {
    loadEnvFile(".env");
  } catch {
    // No .env file; rely on the ambient environment.
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing.");

  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  if (!db) throw new Error("No database connection.");

  const leads = db.collection("leads");

  // 1) Current status.
  for (const old of REMOVED) {
    const res = await leads.updateMany(
      { status: old },
      { $set: { status: MAP[old] } },
    );
    if (res.modifiedCount > 0) {
      console.log(`status ${old} -> ${MAP[old]}: ${res.modifiedCount}`);
    }
  }

  // 2) Status history entries.
  const docs = await leads
    .find({
      $or: [
        { "statusHistory.from": { $in: [...REMOVED] } },
        { "statusHistory.to": { $in: [...REMOVED] } },
      ],
    })
    .toArray();

  for (const doc of docs) {
    const history = ((doc.statusHistory ?? []) as StatusChange[]).map((h) => ({
      ...h,
      from: MAP[h.from as (typeof REMOVED)[number]] ?? h.from,
      to: MAP[h.to as (typeof REMOVED)[number]] ?? h.to,
    }));

    await leads.updateOne(
      { _id: doc._id },
      { $set: { statusHistory: history } },
    );
  }

  if (docs.length > 0) {
    console.log(`statusHistory fixed on ${docs.length} lead(s)`);
  }

  // Report.
  const removedLeft = await leads.countDocuments({
    $or: [
      { "statusHistory.from": { $in: [...REMOVED] } },
      { "statusHistory.to": { $in: [...REMOVED] } },
    ],
  });
  const unknownStatus = await leads.countDocuments({
    status: { $nin: KEEP },
  });

  console.log(`removed values left in statusHistory: ${removedLeft}`);
  console.log(`unknown current statuses: ${unknownStatus}`);

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
