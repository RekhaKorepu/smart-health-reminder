import { Router } from "express";
import { randomUUID } from "node:crypto";
import { getDb } from "../../db/client";
import { validateRegisterInput, validateLoginInput } from "../../domain/validation";
import { hashPassword, verifyPassword, generateToken } from "../../services/authCrypto";

export const authRouter = Router();
const JWT_SECRET = process.env.JWT_SECRET || "smart-health-default-secret-key-12345";

authRouter.post("/register", async (req, res) => {
  try {
    const db = await getDb();
    const validation = validateRegisterInput(req.body);

    if (!validation.ok) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "Invalid registration input.",
        issues: validation.issues,
      });
      return;
    }

    const { name, phoneNumber, password, role } = validation.value!;

    // Check if phone number is already registered
    const existingUser = await db.collection("users").findOne({ phone_number: phoneNumber });
    if (existingUser) {
      res.status(409).json({
        error: "CONFLICT",
        message: "Phone number is already registered.",
      });
      return;
    }

    // Hash password and save user
    const passwordHash = await hashPassword(password);
    const userId = randomUUID();
    const now = new Date().toISOString();

    const userDoc = {
      id: userId,
      name,
      phone_number: phoneNumber,
      password_hash: passwordHash,
      role,
      whatsapp_active: true,
      created_at_utc: now,
      updated_at_utc: now,
    };

    await db.collection("users").insertOne(userDoc);

    // Generate token
    const token = generateToken(
      { id: userId, role, phone: phoneNumber, name },
      JWT_SECRET,
      86400 // 24 hours expiry
    );

    res.status(201).json({
      success: true,
      token,
      user: {
        id: userId,
        name,
        phoneNumber,
        role,
      },
    });
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});

authRouter.post("/login", async (req, res) => {
  try {
    const db = await getDb();
    const validation = validateLoginInput(req.body);

    if (!validation.ok) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "Invalid login input.",
        issues: validation.issues,
      });
      return;
    }

    const { phoneNumber, password } = validation.value!;

    // Find user by phone number
    const user = await db.collection("users").findOne({ phone_number: phoneNumber });
    if (!user) {
      res.status(401).json({
        error: "UNAUTHORIZED",
        message: "Incorrect phone number or password.",
      });
      return;
    }

    // Verify password hash
    const isValid = await verifyPassword(password, String(user.password_hash));
    if (!isValid) {
      res.status(401).json({
        error: "UNAUTHORIZED",
        message: "Incorrect phone number or password.",
      });
      return;
    }

    // Generate token
    const token = generateToken(
      { id: String(user.id), role: String(user.role), phone: String(user.phone_number), name: String(user.name) },
      JWT_SECRET,
      86400 // 24 hours expiry
    );

    res.status(200).json({
      success: true,
      token,
      user: {
        id: String(user.id),
        name: String(user.name),
        phoneNumber: String(user.phone_number),
        role: String(user.role),
      },
    });
  } catch (err: unknown) {
    res.status(500).json({ error: "INTERNAL_ERROR", message: (err as Error).message });
  }
});
