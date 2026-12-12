import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Router } from "express";
import { credentials, HttpError, string } from "./validation.js";

const derive = promisify(scrypt);
const cookie = "atelier_session";
const duration = 8 * 60 * 60 * 1000;
const digest = (token) => createHash("sha256").update(token).digest("hex");
const cookieOptions = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.COOKIE_SECURE === "1",
  path: "/",
};

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64);
  return `${salt}:${key.toString("hex")}`;
}

async function verifyPassword(password, hash) {
  const [salt, saved] = (hash ?? `${"0".repeat(32)}:${"0".repeat(128)}`).split(
    ":",
  );
  const key = await derive(password, salt, 64);
  return timingSafeEqual(Buffer.from(saved, "hex"), key) && Boolean(hash);
}

function getToken(req) {
  return req.headers.cookie?.match(
    /(?:^|;\s*)atelier_session=([a-f0-9]{64})(?=;|$)/,
  )?.[1];
}

export class SessionStore {
  constructor(db) {
    this.db = db;
  }

  async issue(req, res, userId) {
    const token = randomBytes(32).toString("hex");
    await this.db.query(
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
      [digest(token), userId, new Date(Date.now() + duration)],
    );
    await this.remove(req);
    res.cookie(cookie, token, { ...cookieOptions, maxAge: duration });
  }

  async identify(req) {
    const token = getToken(req);
    if (!token) return null;
    const { rows } = await this.db.query(
      `SELECT u.id, u.name, u.email, u.role FROM users u
       JOIN sessions s ON s.user_id = u.id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [digest(token)],
    );
    return rows[0] ?? null;
  }

  async remove(req) {
    const token = getToken(req);
    if (token)
      await this.db.query("DELETE FROM sessions WHERE token_hash = $1", [
        digest(token),
      ]);
  }
}

export const roles = ["viewer", "manager", "master", "admin"];
export function allow(...permitted) {
  return (req, res, next) => {
    if (!permitted.includes(req.user.role))
      return next(
        new HttpError(403, "У вашей роли нет доступа к этому действию."),
      );
    next();
  };
}

function throttle() {
  const attempts = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [ip, entry] of attempts) {
      if (entry.expires <= now) attempts.delete(ip);
    }
    const entry = attempts.get(req.ip) ?? { count: 0, expires: now + 900_000 };
    if (
      ++entry.count > 30 ||
      (!attempts.has(req.ip) && attempts.size >= 10000)
    ) {
      res.set("Retry-After", String(Math.ceil((entry.expires - now) / 1000)));
      return next(
        new HttpError(429, "Слишком много попыток. Повторите вход позже."),
      );
    }
    attempts.set(req.ip, entry);
    next();
  };
}

export function authRouter(db, sessions) {
  const router = Router();
  const limit = throttle();
  router.post("/register", limit, async (req, res) => {
    const { email, password } = credentials(req.body);
    const name = string(req.body.name, "Имя", 2, 100);
    const {
      rows: [user],
    } = await db.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email, role`,
      [name, email, await hashPassword(password)],
    );
    if (!user)
      throw new HttpError(
        409,
        "Пользователь с таким адресом уже зарегистрирован.",
      );
    await sessions.issue(req, res, user.id);
    res.status(201).json(user);
  });
  router.post("/login", limit, async (req, res) => {
    const { email, password } = credentials(req.body);
    const {
      rows: [user],
    } = await db.query(
      "SELECT id, name, email, role, password_hash FROM users WHERE email = $1",
      [email],
    );
    if (!(await verifyPassword(password, user?.password_hash))) {
      throw new HttpError(401, "Электронная почта или пароль указаны неверно.");
    }
    const { password_hash, ...profile } = user;
    await sessions.issue(req, res, user.id);
    res.json(profile);
  });
  return router;
}

export function logout(sessions) {
  return async (req, res) => {
    await sessions.remove(req);
    res.clearCookie(cookie, cookieOptions).status(204).end();
  };
}
