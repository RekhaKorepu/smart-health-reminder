import { Router, Request } from "express";
import { getDb } from "../../db/client";
import {
  generateLinkageToken,
  requestLinkage,
  approveLinkage,
  declineLinkage,
  revokeLinkage,
  listDependents,
  getDependentTimeline,
  listCaregiverAlerts,
  listActiveEmergencies,
  resolveEmergency,
  getWeeklyReports,
  compileWeeklySummaries,
} from "../../services/caregiverService";

export const caregiverRouter = Router();

function uid(req: Request): string {
  return (req.headers["x-user-id"] as string) ?? "anonymous";
}

// POST /caregivers/tokens/generate
caregiverRouter.post("/tokens/generate", async (req, res) => {
  try {
    const db = await getDb();
    const tokenResult = await generateLinkageToken(db, uid(req));
    res.status(201).json(tokenResult);
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

// POST /caregivers/links/request
caregiverRouter.post("/links/request", async (req, res) => {
  try {
    const db = await getDb();
    const { token, permissions } = req.body;
    if (!token) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "Token is required." });
      return;
    }
    const requestResult = await requestLinkage(db, uid(req), token, permissions || {});
    res.status(201).json(requestResult);
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    if (e.status) {
      res.status(e.status).json({ error: e.code || "BAD_REQUEST", message: e.message });
    } else {
      res.status(500).json({ error: "INTERNAL_ERROR", message: e.message });
    }
  }
});

// POST /caregivers/links/:id/approve
caregiverRouter.post("/links/:id/approve", async (req, res) => {
  try {
    const db = await getDb();
    const result = await approveLinkage(db, uid(req), req.params.id);
    res.json(result);
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    if (e.status) {
      res.status(e.status).json({ error: e.code || "BAD_REQUEST", message: e.message });
    } else {
      res.status(500).json({ error: "INTERNAL_ERROR", message: e.message });
    }
  }
});

// POST /caregivers/links/:id/decline
caregiverRouter.post("/links/:id/decline", async (req, res) => {
  try {
    const db = await getDb();
    const result = await declineLinkage(db, uid(req), req.params.id);
    res.json(result);
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    if (e.status) {
      res.status(e.status).json({ error: e.code || "BAD_REQUEST", message: e.message });
    } else {
      res.status(500).json({ error: "INTERNAL_ERROR", message: e.message });
    }
  }
});

// POST /caregivers/links/:id/revoke
caregiverRouter.post("/links/:id/revoke", async (req, res) => {
  try {
    const db = await getDb();
    const result = await revokeLinkage(db, uid(req), req.params.id);
    res.json(result);
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    if (e.status) {
      res.status(e.status).json({ error: e.code || "BAD_REQUEST", message: e.message });
    } else {
      res.status(500).json({ error: "INTERNAL_ERROR", message: e.message });
    }
  }
});

// GET /caregivers/links/pending
caregiverRouter.get("/links/pending", async (req, res) => {
  try {
    const db = await getDb();
    const links = await db.collection("caregiver_links")
      .find({ dependent_id: uid(req), status: "PENDING" })
      .toArray();
    
    // Enrich with caregiver name
    const enriched = await Promise.all(links.map(async (l) => {
      const cg = await db.collection("users").findOne({ id: l.caregiver_id });
      return {
        id: l.id,
        caregiverId: l.caregiver_id,
        caregiverName: cg ? String(cg.name || "Caregiver") : "Caregiver",
        permissions: l.permissions,
        status: l.status,
        createdAtUtc: l.created_at_utc,
      };
    }));
    res.json(enriched);
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

// GET /caregivers/dependents
caregiverRouter.get("/dependents", async (req, res) => {
  try {
    const db = await getDb();
    const dependents = await listDependents(db, uid(req));
    res.json(dependents);
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

// GET /caregivers/dependents/:id/timeline
caregiverRouter.get("/dependents/:id/timeline", async (req, res) => {
  try {
    const db = await getDb();
    const timeline = await getDependentTimeline(db, uid(req), req.params.id);
    res.json(timeline);
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    if (e.status) {
      res.status(e.status).json({ error: e.code || "BAD_REQUEST", message: e.message });
    } else {
      res.status(500).json({ error: "INTERNAL_ERROR", message: e.message });
    }
  }
});

// GET /caregivers/alerts
caregiverRouter.get("/alerts", async (req, res) => {
  try {
    const db = await getDb();
    const alerts = await listCaregiverAlerts(db, uid(req));
    res.json(alerts);
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

// GET /caregivers/emergencies
caregiverRouter.get("/emergencies", async (req, res) => {
  try {
    const db = await getDb();
    const emergencies = await listActiveEmergencies(db, uid(req));
    res.json(emergencies);
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

// POST /caregivers/emergencies/:id/resolve
caregiverRouter.post("/emergencies/:id/resolve", async (req, res) => {
  try {
    const db = await getDb();
    const result = await resolveEmergency(db, uid(req), req.params.id);
    res.json(result);
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    if (e.status) {
      res.status(e.status).json({ error: e.code || "BAD_REQUEST", message: e.message });
    } else {
      res.status(500).json({ error: "INTERNAL_ERROR", message: e.message });
    }
  }
});

// GET /caregivers/dependents/:id/reports/weekly
caregiverRouter.get("/dependents/:id/reports/weekly", async (req, res) => {
  try {
    const db = await getDb();
    const limit = req.query.limit ? Number(req.query.limit) : 10;
    const reports = await getWeeklyReports(db, uid(req), req.params.id, limit);
    res.json(reports);
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    if (e.status) {
      res.status(e.status).json({ error: e.code || "BAD_REQUEST", message: e.message });
    } else {
      res.status(500).json({ error: "INTERNAL_ERROR", message: e.message });
    }
  }
});

// POST /caregivers/weekly-summaries/compile
caregiverRouter.post("/weekly-summaries/compile", async (req, res) => {
  try {
    const db = await getDb();
    // Allow providing a custom date in request body for simulation
    const date = req.body.date ? new Date(String(req.body.date)) : new Date();
    const compiledCount = await compileWeeklySummaries(db, date);
    res.json({ ok: true, compiledCount });
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});
