import { Router } from "express";
import { allow } from "./auth.js";
import { HttpError, number, orderFields, string } from "./validation.js";

export const statuses = ["new", "in_progress", "ready", "issued", "cancelled"];
const sortFields = {
  id: "o.id",
  customer: "lower(o.customer COLLATE pg_unicode_fast)",
  accepted: "o.accepted_on",
  due: "o.due_on",
  amount: "o.amount",
  status: "o.status",
};
const transitions = {
  new: ["in_progress", "cancelled"],
  in_progress: ["ready", "cancelled"],
  ready: ["issued"],
  issued: [],
  cancelled: [],
};
const orderColumns = `o.id, o.service_id, s.name AS service, o.customer, o.phone, o.garment,
  o.notes, o.amount, o.accepted_on::text, o.due_on::text, o.status, o.version,
  (o.due_on < (now() AT TIME ZONE 'Europe/Moscow')::date
    AND o.status IN ('new', 'in_progress')) AS overdue`;
const from = "FROM orders o JOIN services s ON s.id = o.service_id";

export class OrderRepository {
  constructor(db) {
    this.db = db;
  }

  async list(query, role) {
    const q = string(query.q, "Поиск", 0, 120);
    const status = query.status ?? "";
    if (status !== "" && !statuses.includes(status))
      throw new HttpError(400, "Неизвестный статус.");
    const sort = Object.hasOwn(sortFields, query.sort)
      ? sortFields[query.sort]
      : "o.id";
    const direction = query.dir === "asc" ? "ASC" : "DESC";
    const searchFields = "concat_ws(' ', o.id, o.customer, o.garment, s.name";
    const searchable =
      role === "master" ? searchFields + ")" : searchFields + ", o.phone)";
    const { rows } = await this.db.query(
      `SELECT ${orderColumns} ${from}
       WHERE ($1 = '' OR strpos(lower(${searchable} COLLATE pg_unicode_fast), lower($1 COLLATE pg_unicode_fast)) > 0)
         AND ($2 = '' OR o.status = $2)
       ORDER BY ${sort} ${direction}, o.id DESC`,
      [q, status],
    );
    if (role === "master") return rows.map(({ phone, ...row }) => row);
    return rows;
  }

  async create(fields) {
    const {
      rows: [row],
    } = await this.db.query(
      `INSERT INTO orders (service_id, customer, phone, garment, notes, amount, due_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, version`,
      fields,
    );
    return row;
  }

  async change(id, version, fields) {
    const result = await this.db.query(
      `UPDATE orders SET service_id=$1, customer=$2, phone=$3, garment=$4, notes=$5, amount=$6,
        due_on=$7, version=version+1 WHERE id=$8 AND version=$9
        AND status IN ('new', 'in_progress')`,
      [...fields, id, version],
    );
    await this.ensureChanged(result, id);
  }

  async progress(id, version, status, role) {
    const previous = Object.entries(transitions)
      .filter(([, next]) => next.includes(status))
      .map(([key]) => key);
    if (
      !previous.length ||
      (role === "master" && !["in_progress", "ready"].includes(status))
    ) {
      throw new HttpError(422, "Выберите допустимый этап для вашей роли.");
    }
    const result = await this.db.query(
      `UPDATE orders SET status=$1, ready_at=CASE WHEN $1 = 'ready' THEN now() ELSE ready_at END,
       version=version+1 WHERE id=$2 AND version=$3 AND status=ANY($4::text[])`,
      [status, id, version, previous],
    );
    await this.ensureChanged(result, id);
  }

  async remove(id, version) {
    const result = await this.db.query(
      "DELETE FROM orders WHERE id=$1 AND version=$2",
      [id, version],
    );
    await this.ensureChanged(result, id);
  }

  async ensureChanged(result, id) {
    if (result.rowCount) return;
    if (
      !(await this.db.query("SELECT id FROM orders WHERE id=$1", [id])).rowCount
    ) {
      throw new HttpError(404, "Заказ не найден.");
    }
    throw new HttpError(
      409,
      "Заказ изменился или действие недоступно на текущем этапе. Обновите список.",
    );
  }
}

export function ordersRouter(db) {
  const router = Router();
  const orders = new OrderRepository(db);
  const edit = allow("admin", "manager");
  router.get("/", allow("admin", "manager", "master"), async (req, res) => {
    res.json(await orders.list(req.query, req.user.role));
  });
  router.post("/", edit, async (req, res) =>
    res.status(201).json(await orders.create(orderFields(req.body))),
  );
  router.put("/:id", edit, async (req, res) => {
    await orders.change(
      number(req.params.id, "Заказ"),
      number(req.body?.version, "Версия"),
      orderFields(req.body),
    );
    res.status(204).end();
  });
  router.patch(
    "/:id/status",
    allow("admin", "manager", "master"),
    async (req, res) => {
      await orders.progress(
        number(req.params.id, "Заказ"),
        number(req.body?.version, "Версия"),
        req.body?.status,
        req.user.role,
      );
      res.status(204).end();
    },
  );
  router.delete("/:id", edit, async (req, res) => {
    await orders.remove(
      number(req.params.id, "Заказ"),
      number(req.query.version, "Версия"),
    );
    res.status(204).end();
  });
  return router;
}
