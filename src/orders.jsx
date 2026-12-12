import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ClipboardList,
  Clock4,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { api } from "./api.js";
import {
  Badge,
  date,
  editAccess,
  Loading,
  Modal,
  money,
  Notice,
  orderNo,
  PageTitle,
  ResourceError,
  statusLabels,
  today,
  useResource,
} from "./ui.jsx";
import { Metrics } from "./pages.jsx";

const nextByStatus = {
  new: ["in_progress", "cancelled"],
  in_progress: ["ready", "cancelled"],
  ready: ["issued"],
  issued: [],
  cancelled: [],
};
const blank = {
  customer: "",
  phone: "",
  garment: "",
  notes: "",
  service_id: "",
  amount: "",
  due_on: "",
};

function OrderForm({ order, close, saved, onUnauthorized, reload }) {
  const {
    data: services,
    error: serviceError,
    reload: reloadServices,
  } = useResource("/services", onUnauthorized);
  const [form, setForm] = useState(order ?? blank);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = (event) => {
    const { name, value } = event.target;
    setForm((previous) => ({
      ...previous,
      [name]: value,
      ...(name === "service_id" && !order
        ? {
            amount:
              services.find((item) => String(item.id) === value)?.base_price ??
              previous.amount,
          }
        : {}),
    }));
  };
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(order ? "/orders/" + order.id : "/orders", {
        method: order ? "PUT" : "POST",
        body: form,
      });
      saved(order ? "Изменения сохранены." : "Заказ добавлен в журнал.");
    } catch (caught) {
      if (caught.status === 401) onUnauthorized();
      if ([404, 409].includes(caught.status)) reload();
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={order ? "Редактировать " + orderNo(order.id) : "Новый заказ"}
      busy={busy}
      onClose={close}
    >
      <form className="modal-body" onSubmit={submit}>
        <Notice>{error}</Notice>
        {serviceError && (
          <ResourceError error={serviceError} reload={reloadServices} />
        )}
        <div className="form-grid">
          <label>
            Имя клиента
            <input
              autoFocus
              name="customer"
              value={form.customer}
              onChange={field}
              required
              minLength={2}
              maxLength={100}
            />
          </label>
          <label>
            Телефон
            <input
              type="tel"
              name="phone"
              value={form.phone}
              onChange={field}
              required
              maxLength={20}
              placeholder="+7 (___) ___-__-__"
            />
          </label>
          <label>
            Услуга
            <select
              name="service_id"
              value={form.service_id}
              onChange={field}
              required
              disabled={!services}
            >
              <option value="">
                {services ? "Выберите услугу" : "Загрузка справочника…"}
              </option>
              {services?.map((row) => (
                <option value={row.id} key={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Изделие
            <input
              name="garment"
              value={form.garment}
              onChange={field}
              required
              minLength={2}
              maxLength={100}
              placeholder="Например, льняные брюки"
            />
          </label>
          <label>
            Стоимость, ₽
            <input
              type="number"
              name="amount"
              value={form.amount}
              onChange={field}
              min="0.01"
              max="99999999.99"
              step="0.01"
              required
            />
          </label>
          <label>
            Срок исполнения
            <input
              type="date"
              name="due_on"
              value={form.due_on}
              onChange={field}
              min={order?.accepted_on ?? today()}
              required
            />
          </label>
          <label className="full">
            Примечание
            <textarea
              name="notes"
              value={form.notes}
              onChange={field}
              rows={3}
              maxLength={1000}
            />
          </label>
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="button secondary"
            onClick={close}
            disabled={busy}
          >
            Отмена
          </button>
          <button className="button primary" disabled={busy || !services}>
            {busy ? "Сохранение…" : "Сохранить заказ"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function OrderDetails({
  order,
  role,
  close,
  edit,
  remove,
  saved,
  onUnauthorized,
  reload,
}) {
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canEdit = editAccess.includes(role);
  const allowed = nextByStatus[order.status].filter(
    (status) => canEdit || ["in_progress", "ready"].includes(status),
  );

  async function change(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/orders/" + order.id + "/status", {
        method: "PATCH",
        body: { status: target, version: order.version },
      });
      saved("Статус заказа обновлён.");
    } catch (caught) {
      if (caught.status === 401) onUnauthorized();
      if ([404, 409].includes(caught.status)) reload();
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={"Заказ " + orderNo(order.id)} busy={busy} onClose={close}>
      <div className="modal-body">
        <Notice>{error}</Notice>
        <Badge status={order.status} />
        <dl className="details-grid">
          <div>
            <dt>Клиент</dt>
            <dd>{order.customer}</dd>
          </div>
          {order.phone && (
            <div>
              <dt>Телефон</dt>
              <dd>{order.phone}</dd>
            </div>
          )}
          <div>
            <dt>Услуга</dt>
            <dd>{order.service}</dd>
          </div>
          <div>
            <dt>Изделие</dt>
            <dd>{order.garment}</dd>
          </div>
          <div>
            <dt>Принят</dt>
            <dd>{date(order.accepted_on)}</dd>
          </div>
          <div>
            <dt>Исполнить до</dt>
            <dd>{date(order.due_on)}</dd>
          </div>
          <div>
            <dt>Стоимость</dt>
            <dd>{money(order.amount)}</dd>
          </div>
          {order.notes && (
            <div className="full">
              <dt>Примечание</dt>
              <dd className="notes">{order.notes}</dd>
            </div>
          )}
        </dl>
        {allowed.length > 0 && (
          <form className="status-form" onSubmit={change}>
            <label>
              Следующий этап
              <select
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                required
              >
                <option value="">Выберите этап</option>
                {allowed.map((status) => (
                  <option key={status} value={status}>
                    {statusLabels[status]}
                  </option>
                ))}
              </select>
            </label>
            <button className="button primary" disabled={busy || !target}>
              Изменить статус
            </button>
          </form>
        )}
        <div className="modal-actions">
          {canEdit && (
            <button
              className="button danger plain"
              disabled={busy}
              onClick={remove}
            >
              <Trash2 size={16} />
              Удалить
            </button>
          )}
          {canEdit && ["new", "in_progress"].includes(order.status) && (
            <button className="button secondary" disabled={busy} onClick={edit}>
              <Pencil size={16} />
              Редактировать
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function RemoveOrder({ order, close, saved, reload, onUnauthorized }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api(`/orders/${order.id}?version=${order.version}`, {
        method: "DELETE",
      });
      saved("Заказ удалён из журнала.");
    } catch (caught) {
      if (caught.status === 401) onUnauthorized();
      if ([404, 409].includes(caught.status)) reload();
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={"Удалить заказ " + orderNo(order.id) + "?"}
      busy={busy}
      onClose={close}
    >
      <div className="modal-body">
        <Notice>{error}</Notice>
        <p>Запись клиента «{order.customer}» будет удалена из базы.</p>
        <div className="modal-actions">
          <button className="button secondary" onClick={close} disabled={busy}>
            Отмена
          </button>
          <button className="button danger" onClick={remove} disabled={busy}>
            {busy ? "Удаление…" : "Удалить заказ"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function OrdersPage({ user, onUnauthorized }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("id");
  const [dir, setDir] = useState("desc");
  const [dialog, setDialog] = useState(null);
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(1);
  const size = 8;
  const { data, error, loading, reload } = useResource(
    "/orders?" + new URLSearchParams({ q: query, status, sort, dir }),
    onUnauthorized,
  );
  const stats = useResource("/stats", onUnauthorized);
  const editable = editAccess.includes(user.role);
  const totalPages = Math.max(1, Math.ceil((data?.length ?? 0) / size));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * size;

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), 230);
    return () => clearTimeout(timer);
  }, [text]);
  const close = () => setDialog(null);
  function saved(value) {
    setMessage(value);
    close();
    reload();
    stats.reload();
  }
  const dialogProps = {
    order: dialog?.order,
    close,
    saved,
    onUnauthorized,
    reload,
  };
  return (
    <>
      <PageTitle
        eyebrow="Рабочее пространство"
        title="Журнал заказов"
        description="Приём, выполнение и выдача заказов ателье."
      >
        {editable && (
          <button
            className="button primary"
            onClick={() => setDialog({ mode: "create" })}
          >
            <Plus size={19} />
            Новый заказ
          </button>
        )}
      </PageTitle>
      {stats.data && <Metrics stats={stats.data} />}
      {stats.error && (
        <ResourceError error={stats.error} reload={stats.reload} />
      )}
      <Notice success>{message}</Notice>
      <section className="panel orders-panel" aria-label="Таблица заказов">
        <div className="panel-header">
          <div>
            <h2>Заказы</h2>
            <p>{data ? "Найдено записей: " + data.length : "Записи ателье"}</p>
          </div>
        </div>
        <div className="toolbar">
          <label className="search">
            <Search size={18} />
            <input
              aria-label="Поиск по заказам"
              placeholder={
                editable
                  ? "Номер, клиент, услуга или телефон"
                  : "Номер, клиент или услуга"
              }
              maxLength={120}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <select
            aria-label="Фильтр по статусу"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Все статусы</option>
            {Object.entries(statusLabels).map(([key, val]) => (
              <option value={key} key={key}>
                {val}
              </option>
            ))}
          </select>
          <select
            aria-label="Сортировка"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
          >
            <option value="id">По номеру</option>
            <option value="customer">По клиенту</option>
            <option value="accepted">По дате приёма</option>
            <option value="due">По сроку</option>
            <option value="amount">По стоимости</option>
            <option value="status">По статусу</option>
          </select>
          <button
            className="button secondary square"
            aria-label={
              dir === "asc" ? "Порядок: по возрастанию" : "Порядок: по убыванию"
            }
            onClick={() => {
              setDir(dir === "asc" ? "desc" : "asc");
              setPage(1);
            }}
          >
            {dir === "asc" ? <ArrowUp size={18} /> : <ArrowDown size={18} />}
          </button>
        </div>
        {error ? (
          <ResourceError error={error} reload={reload} />
        ) : loading ? (
          <Loading />
        ) : data?.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Номер</th>
                    <th>Клиент</th>
                    <th>Услуга и изделие</th>
                    <th>Статус</th>
                    <th>Срок</th>
                    <th>Стоимость</th>
                    <th>
                      <span className="sr-only">Действия</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.slice(offset, offset + size).map((order) => (
                    <tr key={order.id}>
                      <td>
                        <button
                          className="text-button mono"
                          onClick={() => setDialog({ mode: "details", order })}
                        >
                          {orderNo(order.id)}
                        </button>
                      </td>
                      <td>
                        <strong>{order.customer}</strong>
                        {order.phone && <small>{order.phone}</small>}
                      </td>
                      <td>
                        <strong>{order.service}</strong>
                        <small>{order.garment}</small>
                      </td>
                      <td>
                        <Badge status={order.status} />
                      </td>
                      <td className={order.overdue ? "overdue" : ""}>
                        {date(order.due_on)}
                        {order.overdue && (
                          <small>
                            <Clock4 size={12} /> Просрочен
                          </small>
                        )}
                      </td>
                      <td className="price">{money(order.amount)}</td>
                      <td>
                        <button
                          className="icon-button"
                          aria-label={"Открыть заказ " + orderNo(order.id)}
                          onClick={() => setDialog({ mode: "details", order })}
                        >
                          <Eye size={18} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>
                Показано {offset + 1}–{Math.min(offset + size, data.length)} из{" "}
                {data.length}
              </span>
              <div>
                <button
                  className="button secondary"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Назад
                </button>
                <button
                  className="button secondary"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Далее
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="empty">
            <ClipboardList size={26} />
            <strong>Заказы не найдены</strong>
            <span>
              Измените условия поиска или добавьте заказ при наличии доступа.
            </span>
          </div>
        )}
      </section>
      {dialog?.mode === "create" && <OrderForm {...dialogProps} />}
      {dialog?.mode === "edit" && <OrderForm {...dialogProps} />}
      {dialog?.mode === "details" && (
        <OrderDetails
          {...dialogProps}
          role={user.role}
          edit={() => setDialog({ ...dialog, mode: "edit" })}
          remove={() => setDialog({ ...dialog, mode: "remove" })}
        />
      )}
      {dialog?.mode === "remove" && <RemoveOrder {...dialogProps} />}
    </>
  );
}
