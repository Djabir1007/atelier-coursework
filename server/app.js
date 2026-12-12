import express from "express";
import helmet from "helmet";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { allow, authRouter, logout, roles, SessionStore } from "./auth.js";
import { transaction } from "./db.js";
import { ordersRouter } from "./orders.js";
import { HttpError, number, string } from "./validation.js";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));

export function createApp(db) {
  const app = express();
  const api = express.Router();
  const sessions = new SessionStore(db);
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "upgrade-insecure-requests": null,
          "img-src": ["'self'", "data:"],
        },
      },
    }),
  );
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      ["cross-site", "same-site"].includes(req.get("sec-fetch-site"))
    ) {
      return next(new HttpError(403, "Запрос с другого сайта отклонён."));
    }
    if (
      ["POST", "PUT", "PATCH"].includes(req.method) &&
      !req.is("application/json")
    ) {
      return next(new HttpError(415, "Ожидается запрос в формате JSON."));
    }
    next();
  });
  api.use(express.json({ limit: "16kb" }));
  api.use("/auth", authRouter(db, sessions));
  api.use(async (req, res, next) => {
    req.user = await sessions.identify(req);
    if (!req.user) throw new HttpError(401, "Войдите в систему.");
    next();
  });
  api.get("/auth/me", (req, res) => res.json(req.user));
  api.delete("/auth/session", logout(sessions));
  api.use("/orders", ordersRouter(db));
  api.get("/services", async (req, res) => {
    const { rows } = await db.query(
      "SELECT id, name, category, description, base_price, days FROM services ORDER BY category, name",
    );
    res.json(rows);
  });
  api.get("/stats", async (req, res) => {
    const {
      rows: [stats],
    } = await db.query(`
      SELECT (SELECT count(*)::int FROM users) AS users,
        count(*)::int AS total,
        count(*) FILTER (WHERE status IN ('new', 'in_progress'))::int AS active,
        count(*) FILTER (WHERE status = 'ready')::int AS ready,
        count(*) FILTER (WHERE status IN ('new', 'in_progress')
          AND due_on < (now() AT TIME ZONE 'Europe/Moscow')::date)::int AS overdue,
        round(avg(extract(epoch FROM ready_at - created_at) / 3600), 1) AS average_hours,
        count(ready_at)::int AS ready_sample,
        jsonb_build_object(
          'new', count(*) FILTER (WHERE status = 'new'),
          'in_progress', count(*) FILTER (WHERE status = 'in_progress'),
          'ready', count(*) FILTER (WHERE status = 'ready'),
          'issued', count(*) FILTER (WHERE status = 'issued'),
          'cancelled', count(*) FILTER (WHERE status = 'cancelled')
        ) AS breakdown
      FROM orders`);
    res.json(stats);
  });
  api.get("/users", allow("admin"), async (req, res) => {
    const { rows } = await db.query(
      "SELECT id, name, email, role FROM users ORDER BY id",
    );
    res.json(rows);
  });
  api.patch("/users/:id/role", allow("admin"), async (req, res) => {
    const id = number(req.params.id, "Пользователь");
    const role = string(req.body?.role, "Роль", 1, 16);
    if (!roles.includes(role))
      throw new HttpError(400, "Выберите существующую роль.");
    if (id === req.user.id)
      throw new HttpError(422, "Свою роль нельзя изменить.");
    await transaction(db, async (client) => {
      await client.query("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE");
      const {
        rows: [actor],
      } = await client.query("SELECT role FROM users WHERE id=$1", [
        req.user.id,
      ]);
      if (actor?.role !== "admin")
        throw new HttpError(403, "Назначать роли может администратор.");
      const result = await client.query(
        "UPDATE users SET role=$1 WHERE id=$2",
        [role, id],
      );
      if (!result.rowCount) throw new HttpError(404, "Пользователь не найден.");
    });
    res.status(204).end();
  });
  api.use((req, res, next) =>
    next(new HttpError(404, "Запрошенный раздел API не найден.")),
  );
  app.use("/api", api);
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get("/{*path}", (req, res) =>
      res.sendFile("index.html", { root: dist }),
    );
  }
  app.use((req, res, next) => next(new HttpError(404, "Страница не найдена.")));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError)
      return res.status(error.status).json({ message: error.message });
    if (error.type === "entity.parse.failed")
      return res.status(400).json({ message: "Некорректный формат JSON." });
    if (error.type === "entity.too.large")
      return res
        .status(413)
        .json({ message: "Превышен допустимый размер запроса." });
    if (error.code === "23503")
      return res.status(422).json({ message: "Выбранная услуга не найдена." });
    if (error.code === "23514")
      return res
        .status(422)
        .json({
          message:
            "Проверьте значения. Срок исполнения не может быть раньше даты приёма.",
        });
    console.error(
      "Ошибка запроса",
      req.method,
      req.route?.path ?? req.baseUrl,
      error.code,
    );
    res
      .status(500)
      .json({
        message: "Операцию не удалось выполнить. Повторите попытку позже.",
      });
  });
  return app;
}
