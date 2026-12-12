export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function string(value, label, min, max) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (trimmed.length < min || trimmed.length > max || trimmed.includes("\0")) {
    throw new HttpError(
      400,
      `${label}: допустимо от ${min} до ${max} символов.`,
    );
  }
  return trimmed;
}

export function number(value, label) {
  if (
    !/^\d{1,10}$/.test(String(value)) ||
    Number(value) < 1 ||
    Number(value) > 2147483647
  ) {
    throw new HttpError(400, `Проверьте поле «${label}».`);
  }
  return Number(value);
}

export function credentials(body) {
  const email = string(body?.email, "Электронная почта", 5, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "Укажите корректный адрес электронной почты.");
  }
  const password = body?.password;
  if (
    typeof password !== "string" ||
    password.length < 10 ||
    password.length > 128
  ) {
    throw new HttpError(400, "Пароль должен содержать от 10 до 128 символов.");
  }
  return { email, password };
}

export function orderFields(body = {}) {
  const phone = string(body.phone, "Телефон", 7, 20);
  if (
    !/^\+?[0-9 ()-]+$/.test(phone) ||
    !/^\d{7,15}$/.test(phone.replace(/\D/g, ""))
  ) {
    throw new HttpError(400, "Укажите номер телефона из 7–15 цифр.");
  }
  const due = body.due_on;
  const parsed = typeof due === "string" ? new Date(due) : new Date(NaN);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(due) ||
    due < "2000-01-01" ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== due
  ) {
    throw new HttpError(400, "Укажите действительную дату исполнения.");
  }
  const amount = String(body.amount ?? "");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
    throw new HttpError(
      400,
      "Введите положительную стоимость с точностью до двух знаков.",
    );
  }
  return [
    number(body.service_id, "Услуга"),
    string(body.customer, "Клиент", 2, 100),
    phone,
    string(body.garment, "Изделие", 2, 100),
    string(body.notes, "Примечание", 0, 1000),
    amount,
    due,
  ];
}
