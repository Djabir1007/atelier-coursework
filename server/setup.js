import { readFile } from "node:fs/promises";
import { hashPassword } from "./auth.js";
import { pool, transaction } from "./db.js";
import { credentials, string } from "./validation.js";

const services = [
  [
    "hem",
    "Подшив брюк",
    "Ремонт",
    "Корректировка длины с обработкой нижнего края.",
    850,
    2,
  ],
  [
    "zip",
    "Замена молнии",
    "Ремонт",
    "Снятие старой застёжки и установка новой.",
    1400,
    3,
  ],
  [
    "adjust",
    "Посадка по фигуре",
    "Подгонка",
    "Корректировка объёма по боковым и среднему швам.",
    2200,
    4,
  ],
  [
    "sleeve",
    "Укорочение рукава",
    "Подгонка",
    "Корректировка длины рукава с сохранением отделки.",
    1650,
    3,
  ],
  [
    "dress",
    "Пошив платья",
    "Пошив",
    "Снятие мерок, раскрой, примерка и сборка изделия.",
    8500,
    10,
  ],
  [
    "skirt",
    "Пошив юбки",
    "Пошив",
    "Изготовление юбки по индивидуальным меркам.",
    4900,
    7,
  ],
];

const orders = [
  ["hem", "Полина Крылова", "Классические брюки", 850, 0, 2, "new"],
  ["dress", "Елена Миронова", "Платье из льна", 9600, 1, 8, "in_progress"],
  ["zip", "Максим Волков", "Демисезонная куртка", 1600, 2, 1, "ready", 29],
  ["sleeve", "Анна Орлова", "Шерстяной жакет", 1850, 4, -1, "in_progress"],
  ["adjust", "Софья Лебедева", "Вечернее платье", 2900, 4, 2, "in_progress"],
  ["skirt", "Ирина Белова", "Юбка миди", 5400, 8, 0, "ready", 120],
  ["hem", "Артём Романов", "Джинсы", 950, 6, -2, "issued", 47],
  ["zip", "Вера Литвинова", "Пальто", 1600, 7, -3, "issued", 66],
  ["adjust", "Ольга Синицына", "Костюм", 2600, 3, 3, "cancelled"],
  ["dress", "Мария Тихонова", "Коктейльное платье", 9000, 0, 10, "new"],
];

async function addUser(client, email, password, name, role) {
  await client.query(
    `INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING`,
    [email, await hashPassword(password), name, role],
  );
}

try {
  const demo = process.env.DEMO_SEED === "1";
  const admin = credentials({
    email: process.env.ADMIN_EMAIL ?? (demo ? "admin@atelier.test" : null),
    password: process.env.ADMIN_PASSWORD ?? (demo ? "AtelierDemo2026!" : null),
  });
  const schema = await readFile(
    new URL("../db/schema.sql", import.meta.url),
    "utf8",
  );
  await transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(721022)");
    await client.query(schema);
    await addUser(
      client,
      admin.email,
      admin.password,
      string(process.env.ADMIN_NAME ?? "Администратор", "Имя", 2, 100),
      "admin",
    );
    for (const service of services) {
      await client.query(
        `INSERT INTO services (code, name, category, description, base_price, days)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (code) DO NOTHING`,
        service,
      );
    }
    if (!demo) return;
    await client.query(
      "CREATE TABLE IF NOT EXISTS demo_seed (id boolean PRIMARY KEY CHECK (id))",
    );
    if (
      !(
        await client.query(
          "INSERT INTO demo_seed VALUES (true) ON CONFLICT DO NOTHING",
        )
      ).rowCount
    )
      return;
    await addUser(
      client,
      "manager@atelier.test",
      "AtelierDemo2026!",
      "Нина Соколова",
      "manager",
    );
    await addUser(
      client,
      "master@atelier.test",
      "AtelierDemo2026!",
      "Татьяна Смирнова",
      "master",
    );
    await addUser(
      client,
      "viewer@atelier.test",
      "AtelierDemo2026!",
      "Гость ателье",
      "viewer",
    );
    for (const [
      index,
      [code, customer, garment, amount, age, due, status, ready],
    ] of orders.entries()) {
      await client.query(
        `INSERT INTO orders (service_id, customer, phone, garment, amount, accepted_on, due_on,
         status, created_at, ready_at)
         SELECT id, $2, $3, $4, $5,
           (now() AT TIME ZONE 'Europe/Moscow')::date - $6::int,
           (now() AT TIME ZONE 'Europe/Moscow')::date + $7::int,
           $8, now() - $6::int * interval '1 day',
           now() - $6::int * interval '1 day' + $9::int * interval '1 hour'
         FROM services WHERE code=$1`,
        [
          code,
          customer,
          `+7 (000) 000-00-${String(index + 1).padStart(2, "0")}`,
          garment,
          amount,
          age,
          due,
          status,
          ready ?? null,
        ],
      );
    }
  });
  console.log(
    demo
      ? "Схема и демонстрационные данные готовы."
      : "Схема и справочник готовы.",
  );
} catch (error) {
  console.error("Настройка базы не завершена.", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
