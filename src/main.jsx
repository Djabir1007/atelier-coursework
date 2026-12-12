import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  LogOut,
  Scissors,
  UserRound,
  UsersRound,
} from "lucide-react";
import { api } from "./api.js";
import { AboutPage, ServicesPage, StatsPage, UsersPage } from "./pages.jsx";
import { OrdersPage } from "./orders.jsx";
import {
  Brand,
  Loading,
  Notice,
  ordersAccess,
  PageTitle,
  ResourceError,
  roles,
} from "./ui.jsx";
import "./style.css";

const pages = [
  {
    path: "orders",
    label: "Журнал заказов",
    icon: ClipboardList,
    view: OrdersPage,
    access: ordersAccess,
  },
  {
    path: "services",
    label: "Справочник услуг",
    icon: BookOpen,
    view: ServicesPage,
  },
  { path: "stats", label: "Статистика", icon: BarChart3, view: StatsPage },
  {
    path: "users",
    label: "Пользователи",
    icon: UsersRound,
    view: UsersPage,
    access: ["admin"],
  },
  { path: "about", label: "Об авторе", icon: UserRound, view: AboutPage },
];

function Login({ onLogin, message }) {
  const [registration, setRegistration] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      onLogin(
        await api("/auth/" + (registration ? "register" : "login"), {
          method: "POST",
          body,
        }),
      );
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-layout">
      <div className="auth-cover">
        <Brand />
        <div className="cover-title">
          <span className="cover-icon">
            <Scissors size={48} strokeWidth={1.3} />
          </span>
          <h2>
            Швейное
            <br />
            ателье
          </h2>
          <p>
            Заказы, услуги и работа мастеров
            <br />в одном журнале.
          </p>
        </div>
        <span className="cover-footer">Информационно-справочная система</span>
      </div>
      <div className="auth-main">
        <form className="auth-form" onSubmit={submit}>
          <div className="mobile-brand">
            <Brand />
          </div>
          <p className="eyebrow">Рабочее пространство</p>
          <h1>{registration ? "Регистрация" : "Вход в ателье"}</h1>
          <p>
            {registration
              ? "Создайте учётную запись для доступа к справочнику."
              : "Войдите под своей учётной записью."}
          </p>
          <Notice>{error || message}</Notice>
          {registration && (
            <label>
              Имя
              <input
                name="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
              />
            </label>
          )}
          <label>
            Электронная почта
            <input
              type="email"
              name="email"
              autoComplete="username"
              required
              maxLength={254}
              placeholder="name@example.com"
            />
          </label>
          <label>
            Пароль
            <input
              type="password"
              name="password"
              autoComplete={registration ? "new-password" : "current-password"}
              required
              minLength={10}
              maxLength={128}
              placeholder="От 10 символов"
            />
          </label>
          <button className="button primary" disabled={busy}>
            {busy
              ? "Подождите…"
              : registration
                ? "Создать учётную запись"
                : "Войти"}
          </button>
          <div className="auth-switch">
            {registration ? "Уже есть учётная запись?" : "Впервые в системе?"}{" "}
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => {
                setRegistration(!registration);
                setError("");
              }}
            >
              {registration ? "Войти" : "Зарегистрироваться"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}

function Workspace({ user, onUnauthorized, onLogout }) {
  const [path, setPath] = useState(() => location.hash.slice(1));
  const [exitError, setExitError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const navigate = () => setPath(location.hash.slice(1));
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const available = pages.filter(
    (page) => !page.access || page.access.includes(user.role),
  );
  const active = path
    ? available.find((page) => page.path === path)
    : available[0];
  const View = active?.view;

  async function logout() {
    setExitError("");
    setBusy(true);
    try {
      await api("/auth/session", { method: "DELETE" });
      onLogout();
    } catch (error) {
      if (error.status === 401) onLogout();
      else setExitError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Главное меню">
          {available.map(({ icon: Icon, ...entry }) => (
            <a
              key={entry.path}
              href={"#" + entry.path}
              aria-current={active?.path === entry.path ? "page" : undefined}
            >
              <Icon size={18} />
              <span>{entry.label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="account">
            <div className="avatar">
              {user.name
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0])
                .join("")
                .toUpperCase()}
            </div>
            <div>
              <strong>{user.name}</strong>
              <small>{roles[user.role]}</small>
            </div>
          </div>
          <button className="exit" onClick={logout} disabled={busy}>
            <LogOut size={17} />
            Выйти
          </button>
        </div>
      </aside>
      <main id="content" className="content">
        <Notice>{exitError}</Notice>
        {View ? (
          <View user={user} onUnauthorized={onUnauthorized} />
        ) : (
          <>
            <PageTitle
              title="Раздел недоступен"
              description="Перейдите в один из разделов главного меню."
            />
            <a className="button primary" href={"#" + available[0].path}>
              Открыть доступный раздел
            </a>
          </>
        )}
      </main>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(undefined);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const checkSession = useCallback(async (signal) => {
    setLoadError("");
    try {
      setUser(await api("/auth/me", { signal }));
    } catch (error) {
      if (signal?.aborted) return;
      if (error.status === 401) setUser(null);
      else setLoadError(error.message);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    checkSession(controller.signal);
    return () => controller.abort();
  }, [checkSession]);
  const onUnauthorized = useCallback(() => {
    setMessage("Сессия завершилась. Войдите снова.");
    setUser(null);
  }, []);
  function clearRoute() {
    history.replaceState(null, "", location.pathname + location.search);
  }
  if (loadError)
    return (
      <main className="initial">
        <Brand />
        <ResourceError error={loadError} reload={() => checkSession()} />
      </main>
    );
  if (user === undefined)
    return (
      <main className="initial">
        <Loading />
      </main>
    );
  if (!user)
    return (
      <Login
        message={message}
        onLogin={(next) => {
          clearRoute();
          setMessage("");
          setUser(next);
        }}
      />
    );
  return (
    <Workspace
      user={user}
      onUnauthorized={onUnauthorized}
      onLogout={() => {
        clearRoute();
        setMessage("");
        setUser(null);
      }}
    />
  );
}

createRoot(document.getElementById("root")).render(<App />);
