export async function api(path, { method = "GET", body, signal } = {}) {
  let response;
  try {
    response = await fetch("/api" + path, {
      method,
      signal,
      ...(body === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error(
      "Нет соединения с сервером. Проверьте подключение и повторите попытку.",
    );
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const error = new Error(
      data?.message ?? "Сервер не ответил в ожидаемом формате.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}
