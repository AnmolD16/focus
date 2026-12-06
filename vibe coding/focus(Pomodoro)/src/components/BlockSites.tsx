import { FormEvent, useCallback, useEffect, useState } from "react";
import type { BlockedSite } from "../types";
import { useTimer } from "../hooks/useTimer";

export default function BlockSites() {
  const timer = useTimer();
  const [sites, setSites] = useState<BlockedSite[]>([]);
  const [host, setHost] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(false);

  const refresh = useCallback(async () => {
    const [list, status] = await Promise.all([
      window.focusApp.blocks.list(),
      window.focusApp.blocks.status(),
    ]);
    setSites(list);
    setActive(status.active);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    void window.focusApp.blocks.status().then((s) => setActive(s.active));
  }, [timer.kind, timer.active]);

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await window.focusApp.blocks.add(host);
      setHost("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add site");
    }
  }

  async function onRemove(id: string) {
    setError(null);
    await window.focusApp.blocks.remove(id);
    await refresh();
  }

  const blockingNow = timer.active && timer.kind === "work";

  return (
    <div className="block-page">
      <div className="block-header">
        <div>
          <h2>Block websites</h2>
          <p>
            During focus, these sites are blocked system-wide. During breaks you
            can use Safari and other apps normally — blocks lift for the break
            and return when the next focus block starts.
          </p>
        </div>
        <div className={`block-status ${blockingNow || active ? "on" : ""}`}>
          {blockingNow || active ? "Blocking now" : "Idle — not blocking"}
        </div>
      </div>

      <form className="task-composer" onSubmit={(e) => void onAdd(e)}>
        <input
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="youtube.com"
          aria-label="Website to block"
        />
        <button className="btn btn-primary" type="submit">
          Add
        </button>
      </form>

      {error && <p className="form-error">{error}</p>}

      {sites.length === 0 ? (
        <div className="empty">No sites yet. Add domains you want blocked while focusing.</div>
      ) : (
        <ul className="block-list">
          {sites.map((site) => (
            <li key={site.id} className="block-row">
              <span>{site.host}</span>
              <button
                className="btn btn-ghost btn-small"
                onClick={() => void onRemove(site.id)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="block-note">
        macOS will ask for your password the first time a focus session starts
        with sites on this list. Focus only edits a marked section of
        <code> /etc/hosts</code>.
      </p>
    </div>
  );
}
