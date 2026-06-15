import { Request, Response, NextFunction } from "express";
import { verifyToken } from "../../services/authCrypto";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role: "DEPENDENT" | "CAREGIVER";
    phoneNumber: string;
    name: string;
  };
}

const JWT_SECRET = process.env.JWT_SECRET || "smart-health-default-secret-key-12345";

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Authorization header is required." });
    return;
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Authorization header must be Bearer <token>." });
    return;
  }

  const token = parts[1];
  const decoded = verifyToken<{ id: string; role: "DEPENDENT" | "CAREGIVER"; phone: string; name: string }>(token, JWT_SECRET);

  if (!decoded) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Invalid or expired token." });
    return;
  }

  req.user = {
    id: decoded.id,
    role: decoded.role,
    phoneNumber: decoded.phone,
    name: decoded.name,
  };

  // Propagate to legacy header for compatibility across existing routes
  req.headers["x-user-id"] = decoded.id;

  next();
}
