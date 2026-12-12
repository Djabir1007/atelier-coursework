import { useEffect, useRef, useState } from "react";
import { AlertCircle, LoaderCircle, Scissors, X } from "lucide-react";
import { api } from "./api.js";

export const roles = {
  viewer: "Наблюдатель",
  manager: "Приёмщик",
  master: "Мастер",
  admin: "Администратор",
};
export const statusLabels = {
  new: "Принят",
  in_progress: "В работе",
  ready: "Готов",
  issued: "Выдан",
  cancelled: "Отменён",
};
export const ordersAccess = ["admin", "manager", "master"];
export const editAccess = ["admin", "manager"];

const currency = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
const dates = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium",
  timeZone: "UTC",
});
export const money = (value) => currency.format(value);
export const date = (value) => dates.format(new Date(value + "T00:00:00Z"));
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(
    new Date(),
  );
export const orderNo = (value) => "#" + String(value).padStart(4, "0");

export function useResource(path, onUnauthorized) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, error: "", loading: true }));
    api(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ data, error: "", loading: false });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401) onUnauthorized();
        setState({ data: null, error: error.message, loading: false });
      });
    return () => controller.abort();
  }, [path, generation, onUnauthorized]);
  return { ...state, reload: () => setGeneration((n) => n + 1) };
}

export function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <Scissors size={21} />
      </div>
      <div>
        <strong>Строчка</strong>
        <small>Швейное ателье</small>
      </div>
    </div>
  );
}

export function Notice({ children, success = false }) {
  if (!children) return null;
  return (
    <div
      role={success ? "status" : "alert"}
      className={"notice " + (success ? "success" : "")}
    >
      <AlertCircle size={17} />
      {children}
    </div>
  );
}

export function Loading() {
  return (
    <div className="empty" role="status">
      <LoaderCircle className="spin" size={22} />
      Загрузка данных…
    </div>
  );
}

export function ResourceError({ error, reload }) {
  return (
    <div className="resource-error">
      <Notice>{error}</Notice>
      <button className="button secondary" onClick={reload}>
        Повторить запрос
      </button>
    </div>
  );
}

export function PageTitle({ eyebrow, title, description, children }) {
  return (
    <header className="page-title">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {children}
    </header>
  );
}

export function Badge({ status }) {
  return (
    <span className={"badge status-" + status}>
      <i />
      {statusLabels[status]}
    </span>
  );
}

export function Modal({ title, children, onClose, busy = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="modal-heading"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="modal-head">
        <h2 id="modal-heading">{title}</h2>
        <button
          className="icon-button"
          disabled={busy}
          onClick={onClose}
          aria-label="Закрыть"
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
