import { after, before, test } from "node:test";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import pg from "pg";
import { createApp } from "../server/app.js";
import { hashPassword } from "../server/auth.js";

if (!process.env.TEST_DATABASE_URL)
  throw new Error("Задайте TEST_DATABASE_URL для тестового PostgreSQL.");

const schema = "test_atelier_" + randomBytes(6).toString("hex");
const root = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
const db = new pg.Pool({
  connectionString: process.env.TEST_DATABASE_URL,
  options: "-c search_path=" + schema,
});
const password = "TestAtelier2026!";
let server;
let base;
let service;
const cookies = {};

async function request(path, { method = "GET", role, body } = {}) {
  const headers = {};
  if (role) headers.cookie = cookies[role];
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(base + "/api" + path, {
    method,
    headers,
    body: JSON.stringify(body),
  });
  return {
    status: response.status,
    cookie: response.headers.get("set-cookie"),
    data: response.status === 204 ? null : await response.json(),
  };
}

before(async () => {
  await root.query("CREATE SCHEMA " + schema);
  await db.query(
    await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"),
  );
  const hash = await hashPassword(password);
  for (const role of ["admin", "manager", "master"]) {
    await db.query(
      "INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4)",
      [role, role + "@test.invalid", hash, role],
    );
  }
  service = (
    await db.query(`INSERT INTO services(code,name,category,description,base_price,days)
     VALUES('test','Подшив брюк','Ремонт','Подшив края',500,2) RETURNING id`)
  ).rows[0].id;
  server = createApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
  for (const role of ["admin", "manager", "master"]) {
    const response = await request("/auth/login", {
      method: "POST",
      body: { email: role + "@test.invalid", password },
    });
    assert.equal(response.status, 200);
    cookies[role] = response.cookie.split(";")[0];
  }
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.end();
  await root.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  await root.end();
});

const fields = () => ({
  service_id: service,
  customer: "Елена Иванова",
  garment: "Брюки",
  phone: "+7 (000) 111-22-33",
  amount: "850.10",
  due_on: "2099-12-01",
  notes: "Сохранить длину подкладки",
});
const create = (body = fields()) =>
  request("/orders", { method: "POST", role: "manager", body });

test("Гостю закрыты данные, неверный пароль отклонён", async () => {
  for (const path of ["/orders", "/services", "/stats", "/users"])
    assert.equal((await request(path)).status, 401);
  assert.equal(
    (
      await request("/auth/login", {
        method: "POST",
        body: { email: "admin@test.invalid", password: "BadPassword2026!" },
      })
    ).status,
    401,
  );
});

test("Регистрация выдаёт ограниченную роль, выход завершает сессию", async () => {
  const signup = {
    name: "Студент",
    email: "student@test.invalid",
    password,
    role: "admin",
  };
  const joined = await request("/auth/register", {
    method: "POST",
    body: signup,
  });
  assert.equal(joined.status, 201);
  assert.equal(joined.data.role, "viewer");
  assert.match(joined.cookie, /HttpOnly.*SameSite=Strict/i);
  cookies.viewer = joined.cookie.split(";")[0];
  assert.equal(
    (await request("/auth/register", { method: "POST", body: signup })).status,
    409,
  );
  assert.equal((await request("/services", { role: "viewer" })).status, 200);
  assert.equal((await request("/orders", { role: "viewer" })).status, 403);
  assert.equal(
    (await request("/auth/session", { role: "viewer", method: "DELETE" }))
      .status,
    204,
  );
  assert.equal((await request("/services", { role: "viewer" })).status, 401);
});

test("Журнал: создание, поиск без учёта регистра, сортировка, редактирование и удаление", async () => {
  const first = await create();
  const second = await create({
    ...fields(),
    customer: "Анна Орлова",
    amount: "1950.50",
  });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const search = await request("/orders?q=" + encodeURIComponent("ЕЛЕНА"), {
    role: "manager",
  });
  assert.deepEqual(
    search.data.map((row) => row.id),
    [first.data.id],
  );
  const all = await request("/orders?sort=amount&dir=desc", {
    role: "manager",
  });
  assert.deepEqual(
    all.data.map((row) => row.id),
    [second.data.id, first.data.id],
  );
  const path = "/orders/" + first.data.id;
  const update = () =>
    request(path, {
      method: "PUT",
      role: "manager",
      body: { ...fields(), amount: "950", version: 1 },
    });
  assert.equal((await update()).status, 204);
  assert.equal((await update()).status, 409);
  assert.equal(
    (await request(path + "?version=2", { method: "DELETE", role: "manager" }))
      .status,
    204,
  );
  assert.equal(
    (await request(path + "?version=2", { method: "DELETE", role: "manager" }))
      .status,
    404,
  );
});

test("Некорректные сумма, календарная дата, срок и связь с услугой отклонены", async () => {
  for (const change of [
    { amount: "-1" },
    { due_on: "2099-02-29" },
    { phone: "неизвестен" },
  ]) {
    assert.equal((await create({ ...fields(), ...change })).status, 400);
  }
  assert.equal(
    (await create({ ...fields(), due_on: "2000-01-01" })).status,
    422,
  );
  assert.equal((await create({ ...fields(), service_id: 80000 })).status, 422);
  assert.equal(
    (await request("/orders?status=unknown", { role: "manager" })).status,
    400,
  );
});

test("Мастер ведёт этапы, приёмщик выдаёт, PostgreSQL рассчитывает время ожидания", async () => {
  const {
    data: { id },
  } = await create();
  const advance = (role, status, version) =>
    request("/orders/" + id + "/status", {
      method: "PATCH",
      role,
      body: { version, status },
    });
  const masterList = await request("/orders", { role: "master" });
  assert.ok(masterList.data.every((row) => !("phone" in row)));
  assert.equal(
    (
      await request("/orders", {
        method: "POST",
        role: "master",
        body: fields(),
      })
    ).status,
    403,
  );
  assert.equal((await advance("master", "ready", 1)).status, 409);
  assert.equal((await advance("master", "in_progress", 1)).status, 204);
  await db.query(
    "UPDATE orders SET created_at=now()-interval '2 hours' WHERE id=$1",
    [id],
  );
  assert.equal((await advance("master", "ready", 2)).status, 204);
  assert.equal((await advance("master", "issued", 3)).status, 422);
  assert.equal((await advance("manager", "issued", 3)).status, 204);
  const stats = await request("/stats", { role: "manager" });
  assert.equal(stats.data.ready_sample, 1);
  assert.equal(stats.data.breakdown.issued, 1);
  assert.equal(stats.data.users, 4);
  assert.equal(Number(stats.data.average_hours), 2);
});

test("Только администратор назначает роли, изменения применяются уже к действующей сессии", async () => {
  assert.equal((await request("/users", { role: "master" })).status, 403);
  const { data } = await request("/users", { role: "admin" });
  const admin = data.find((row) => row.role === "admin");
  const master = data.find((row) => row.role === "master");
  const change = (actingRole, id, role) =>
    request("/users/" + id + "/role", {
      method: "PATCH",
      role: actingRole,
      body: { role },
    });
  assert.equal((await change("manager", master.id, "admin")).status, 403);
  assert.equal((await change("admin", admin.id, "viewer")).status, 422);
  assert.equal((await change("admin", master.id, "viewer")).status, 204);
  assert.equal((await request("/orders", { role: "master" })).status, 403);
});

test("Ошибки API возвращают осмысленные статусы", async () => {
  assert.equal((await request("/missing", { role: "admin" })).status, 404);
  const malformed = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(malformed.status, 400);
  const badType = await fetch(base + "/api/auth/login", {
    method: "POST",
    body: "hello",
  });
  assert.equal(badType.status, 415);
});
