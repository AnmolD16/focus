import { useEffect, useState } from "react";
import MainApp from "./views/MainApp";
import WidgetView from "./views/WidgetView";
import BreakView from "./views/BreakView";

type Role = "main" | "widget" | "break";

function roleFromHash(): Role {
  const hash = window.location.hash.replace("#", "");
  if (hash.startsWith("/widget")) return "widget";
  if (hash.startsWith("/break")) return "break";
  return "main";
}

export default function App() {
  const [role, setRole] = useState<Role>(roleFromHash);

  useEffect(() => {
    const applyRole = (next: Role) => {
      setRole(next);
      document.documentElement.classList.toggle("widget-page", next === "widget");
      document.documentElement.classList.toggle("break-page", next === "break");
    };

    applyRole(roleFromHash());
    const onHash = () => applyRole(roleFromHash());
    window.addEventListener("hashchange", onHash);

    void window.focusApp?.window.role().then((r) => {
      if (r) applyRole(r);
    });

    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (role === "widget") return <WidgetView />;
  if (role === "break") return <BreakView />;
  return <MainApp />;
}
