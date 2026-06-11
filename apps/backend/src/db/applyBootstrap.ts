import type { Db } from "mongodb";
import { buildBootstrapPlan } from "../persistence/bootstrap";

export interface BootstrapResult {
  collection: string;
  indexesCreated: number;
  error?: string;
}

export async function applyBootstrap(db: Db): Promise<BootstrapResult[]> {
  const plan = buildBootstrapPlan();
  const results: BootstrapResult[] = [];

  for (const item of plan) {
    try {
      const collection = db.collection(item.collection);
      const indexSpecs = item.indexes.map((idx) => ({
        key: idx.key,
        name: idx.name,
        unique: idx.unique ?? false,
        sparse: idx.sparse ?? false,
      }));

      try {
        await collection.createIndexes(indexSpecs);
      } catch (err: any) {
        if (err.message && err.message.includes("existing index")) {
          for (const spec of indexSpecs) {
            try {
              await collection.dropIndex(spec.name);
            } catch {}
          }
          await collection.createIndexes(indexSpecs);
        } else {
          throw err;
        }
      }
      results.push({ collection: item.collection, indexesCreated: indexSpecs.length });
    } catch (err) {
      results.push({
        collection: item.collection,
        indexesCreated: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Seed default escalation policies
  try {
    await db.collection("escalation_policies").updateOne(
      { id: "policy-medication-default" },
      {
        $set: {
          id: "policy-medication-default",
          name: "Default Medication Policy",
          path: "MEDICATION",
          steps: [
            { channel: "PUSH", delay_minutes: 0 },
            { channel: "SMS", delay_minutes: 15 },
            { channel: "VOICE", delay_minutes: 30 }
          ],
          miss_window_minutes: 45,
          created_at_utc: new Date().toISOString(),
          updated_at_utc: new Date().toISOString()
        }
      },
      { upsert: true }
    );

    await db.collection("escalation_policies").updateOne(
      { id: "policy-hydration-default" },
      {
        $set: {
          id: "policy-hydration-default",
          name: "Default Hydration Policy",
          path: "HYDRATION",
          steps: [
            { channel: "PUSH", delay_minutes: 0 }
          ],
          miss_window_minutes: 120,
          created_at_utc: new Date().toISOString(),
          updated_at_utc: new Date().toISOString()
        }
      },
      { upsert: true }
    );
  } catch (err) {
    console.error("Error seeding default escalation policies:", err);
  }

  return results;
}
