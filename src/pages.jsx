import { useState } from "react";
import {
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Clock4,
  GraduationCap,
  Mail,
  Scissors,
  UsersRound,
} from "lucide-react";
import { api } from "./api.js";
import {
  Badge,
  Loading,
  money,
  Notice,
  PageTitle,
  ResourceError,
  roles,
  statusLabels,
  useResource,
} from "./ui.jsx";

export function Metrics({ stats, expanded = false }) {
  const values = expanded
    ? [
        [UsersRound, "Пользователи", stats.users, "Все учётные записи"],
        [ClipboardList, "Всего заказов", stats.total, "Все записи журнала"],
        [
          Clock4,
          "До готовности",
          stats.average_hours === null
            ? "—"
            : stats.average_hours.replace(".", ",") + " ч",
          "Выборка: " + stats.ready_sample,
        ],
      ]
    : [
        [ClipboardList, "Всего заказов", stats.total, "Записей в журнале"],
        [Clock4, "В процессе", stats.active, "Принятые и в работе"],
        [BadgeCheck, "Готовы к выдаче", stats.ready, "Ожидают клиента"],
        [CalendarClock, "Просрочены", stats.overdue, "Требуют внимания"],
      ];
  return (
    <div className="metrics" data-expanded={expanded}>
      {values.map(([Icon, title, value, note]) => (
        <div className="metric" key={title}>
          <div className="metric-label">
            <span>{title}</span>
            <Icon size={18} />
          </div>
          <strong>{value}</strong>
          <small>{note}</small>
        </div>
      ))}
    </div>
  );
}

export function StatsPage({ onUnauthorized }) {
  const {
    data: stats,
    error,
    loading,
    reload,
  } = useResource("/stats", onUnauthorized);
  return (
    <>
      <PageTitle
        title="Статистика"
        description="Количество пользователей и выполнение заказов ателье."
      />
      {error ? (
        <ResourceError error={error} reload={reload} />
      ) : loading ? (
        <Loading />
      ) : (
        stats && (
          <>
            <Metrics stats={stats} expanded />
            <section className="panel chart">
              <h2>Заказы по статусам</h2>
              <p>Число записей журнала на каждом этапе.</p>
              <div className="chart-rows">
                {Object.keys(statusLabels).map((status) => {
                  const value = stats.breakdown[status];
                  return (
                    <div className="chart-row" key={status}>
                      <Badge status={status} />
                      <meter
                        min={0}
                        max={Math.max(stats.total, 1)}
                        value={value}
                        aria-label={statusLabels[status]}
                      />
                      <strong>{value}</strong>
                    </div>
                  );
                })}
              </div>
              <p className="chart-note">
                Среднее время рассчитано от регистрации заказа до первого
                перехода в статус «Готов». В расчёт входят готовые и выданные
                заказы.
              </p>
            </section>
          </>
        )
      )}
    </>
  );
}

export function ServicesPage({ onUnauthorized }) {
  const { data, error, loading, reload } = useResource(
    "/services",
    onUnauthorized,
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const needle = query.trim().toLocaleLowerCase("ru");
  const filtered = data?.filter(
    (item) =>
      (!category || item.category === category) &&
      [item.name, item.description, item.category].some((value) =>
        value.toLocaleLowerCase("ru").includes(needle),
      ),
  );
  return (
    <>
      <PageTitle
        title="Справочник услуг"
        description="Виды работ, базовая стоимость и ориентировочные сроки."
      />
      {error ? (
        <ResourceError error={error} reload={reload} />
      ) : loading ? (
        <Loading />
      ) : (
        data && (
          <>
            <section className="panel catalog">
              <div className="toolbar">
                <input
                  aria-label="Поиск услуги"
                  placeholder="Найти услугу"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <select
                  aria-label="Категория услуги"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  <option value="">Все категории</option>
                  {[...new Set(data.map((row) => row.category))].map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </div>
              {filtered.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Услуга</th>
                        <th>Категория</th>
                        <th>Описание</th>
                        <th>От, ₽</th>
                        <th>Срок, дн.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <strong>{row.name}</strong>
                          </td>
                          <td>{row.category}</td>
                          <td>{row.description}</td>
                          <td className="price">{money(row.base_price)}</td>
                          <td>{row.days}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty">
                  <Scissors size={24} />
                  Услуги не найдены.
                </div>
              )}
            </section>
          </>
        )
      )}
    </>
  );
}

export function UsersPage({ user, onUnauthorized }) {
  const { data, error, loading, reload } = useResource(
    "/users",
    onUnauthorized,
  );
  const [filter, setFilter] = useState("");
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState({});
  const needle = filter.trim().toLocaleLowerCase("ru");

  async function save(row) {
    setBusy(row.id);
    setNotice({});
    try {
      await api("/users/" + row.id + "/role", {
        method: "PATCH",
        body: { role: edits[row.id] },
      });
      setNotice({ message: "Роль пользователя обновлена.", success: true });
      reload();
    } catch (caught) {
      if (caught.status === 401) onUnauthorized();
      setNotice({ message: caught.message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageTitle
        title="Пользователи"
        description="Назначение ролей зарегистрированным пользователям."
      />
      <Notice success={notice.success}>{notice.message}</Notice>
      {error ? (
        <ResourceError error={error} reload={reload} />
      ) : loading ? (
        <Loading />
      ) : (
        data && (
          <section className="panel catalog">
            <div className="toolbar">
              <input
                aria-label="Поиск пользователя"
                placeholder="Имя или электронная почта"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Имя</th>
                    <th>Электронная почта</th>
                    <th>Роль</th>
                    <th>Действие</th>
                  </tr>
                </thead>
                <tbody>
                  {data
                    .filter((row) =>
                      (row.name + " " + row.email)
                        .toLocaleLowerCase("ru")
                        .includes(needle),
                    )
                    .map((row) => (
                      <tr key={row.id}>
                        <td>
                          <strong>{row.name}</strong>
                          {row.id === user.id && (
                            <small>Ваша учётная запись</small>
                          )}
                        </td>
                        <td>{row.email}</td>
                        <td>
                          {row.id === user.id ? (
                            roles[row.role]
                          ) : (
                            <select
                              aria-label={"Роль для " + row.name}
                              value={edits[row.id] ?? row.role}
                              disabled={busy !== null}
                              onChange={(event) =>
                                setEdits({
                                  ...edits,
                                  [row.id]: event.target.value,
                                })
                              }
                            >
                              {Object.entries(roles).map(([key, label]) => (
                                <option key={key} value={key}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td>
                          {row.id !== user.id && (
                            <button
                              className="button secondary"
                              onClick={() => save(row)}
                              disabled={
                                busy !== null ||
                                !edits[row.id] ||
                                edits[row.id] === row.role
                              }
                            >
                              {busy === row.id ? "Сохранение…" : "Сохранить"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!data.some((row) =>
              (row.name + " " + row.email)
                .toLocaleLowerCase("ru")
                .includes(needle),
            ) && <div className="empty">Пользователи не найдены.</div>}
          </section>
        )
      )}
    </>
  );
}

export function AboutPage() {
  return (
    <>
      <PageTitle
        title="Об авторе"
        description="Курсовая работа по дисциплине «Современные технологии программирования»."
      />
      <div className="panel about">
        <div className="profile">
          <div className="avatar large">ДП</div>
          <div>
            <h2>Пашаев Джабир Эльданиз оглы</h2>
            <p>Информационно-справочная система швейного ателье</p>
          </div>
        </div>
        <dl>
          <div>
            <GraduationCap size={21} />
            <span>
              <dt>Учебная группа</dt>
              <dd>
                ТРПО24-2, Финансовый университет при Правительстве Российской
                Федерации
              </dd>
            </span>
          </div>
          <div>
            <Mail size={21} />
            <span>
              <dt>Контакт</dt>
              <dd>
                <a href="https://t.me/jbrxv" rel="noreferrer" target="_blank">
                  @jbrxv
                </a>
              </dd>
            </span>
          </div>
          <div>
            <CalendarDays size={21} />
            <span>
              <dt>Даты работы</dt>
              <dd>15 октября — 10 декабря 2026 года</dd>
            </span>
          </div>
          <div>
            <Scissors size={21} />
            <span>
              <dt>Опыт работы с технологиями</dt>
              <dd>
                В рамках курсовой работы разработаны компоненты и формы на
                React, маршруты REST API на Express и схема PostgreSQL с
                ограничениями целостности.
              </dd>
            </span>
          </div>
        </dl>
      </div>
    </>
  );
}
