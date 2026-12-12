import { createApp } from "./app.js";
import { pool } from "./db.js";

const app = createApp(pool);
const server = app.listen(
  Number(process.env.PORT ?? 3000),
  process.env.HOST ?? "127.0.0.1",
  () => {
    console.log(
      `Ателье «Строчка» · http://${server.address().address}:${server.address().port}`,
    );
  },
);
server.on("error", (error) => {
  console.error("Не удалось запустить сервер:", error.message);
  process.exitCode = 1;
});
const cleanup = setInterval(
  () => {
    pool
      .query("DELETE FROM sessions WHERE expires_at <= now()")
      .catch((error) => console.error("Очистка сессий:", error.code));
  },
  60 * 60 * 1000,
).unref();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    clearInterval(cleanup);
    server.close(() => pool.end());
  });
}
