"use client";
import { useRef, useState } from "react";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  Home,
  Plus,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "./ui/button";
const path = "/api/v1/integrations/home-assistant";
export function HomeAssistantSettings({ onAdd }: { onAdd: () => void }) {
  const { data, error, mutate } = useSWR<{
    connected: boolean;
    canManage: boolean;
    url?: string;
  }>(path, async (u: string) => {
    const r = await fetch(u);
    if (!r.ok) throw Error();
    return r.json();
  });
  const {
    data: cameras,
    error: cameraError,
    mutate: reloadCameras,
  } = useSWR<{ cameras: unknown[] }>(
    data?.connected && data.canManage ? path + "/cameras" : null,
    async (u: string) => {
      const r = await fetch(u);
      if (!r.ok) throw Error();
      return r.json();
    },
  );
  const edit = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false),
    [session, setSession] = useState(0);
  const form = (
    <form
      key={session}
      className="integration-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const element = e.currentTarget,
          f = new FormData(element);
        setBusy(true);
        setMessage("");
        setFailed(false);
        try {
          const r = await fetch(path, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: f.get("url"), token: f.get("token") }),
          });
          const result = await r.json();
          if (!r.ok) throw Error(result.error ?? "Could not connect.");
          element.reset();
          edit.current?.close();
          await mutate();
          await reloadCameras();
          setMessage(
            `Connection verified · ${result.cameraCount} cameras available.`,
          );
        } catch (e) {
          setFailed(true);
          setMessage(e instanceof Error ? e.message : "Could not connect.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Home Assistant URL
        <input
          name="url"
          type="url"
          required
          defaultValue={data?.url ?? ""}
          placeholder="https://homeassistant.example.com"
        />
      </label>
      <label>
        Long-Lived Access Token
        <input
          name="token"
          type="password"
          required
          minLength={20}
          maxLength={8192}
          autoComplete="off"
          placeholder={
            data?.connected
              ? "Enter a new token to replace the connection"
              : "Paste your token"
          }
        />
      </label>
      <p className="muted">
        Create a token in Home Assistant → your profile → Security. It is
        encrypted on this server and never returned after saving.
      </p>
      {failed && message && (
        <div role="alert" className="inline-error">
          <AlertCircle size={18} />
          {message}
        </div>
      )}
      <div className="actions">
        {data?.connected && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => edit.current?.close()}
          >
            Cancel
          </Button>
        )}
        <Button disabled={busy}>
          {busy
            ? "Connecting…"
            : data?.connected
              ? "Update connection"
              : "Connect Home Assistant"}
        </Button>
      </div>
    </form>
  );
  return (
    <section className="panel home-assistant-settings">
      <div className="profile-section-heading">
        <h2>
          <Home size={20} /> Home Assistant
        </h2>
        {data?.connected && data.canManage && (
          <Button
            size="icon"
            variant="ghost"
            className="integration-disconnect"
            aria-label="Disconnect Home Assistant"
            title="Disconnect Home Assistant"
            disabled={busy}
            onClick={async () => {
              if (
                !window.confirm(
                  "Disconnect Home Assistant? Imported cameras will be kept, but their images will stop until you reconnect.",
                )
              )
                return;
              setBusy(true);
              setMessage("");
              try {
                const r = await fetch(path, { method: "DELETE" });
                if (!r.ok) throw Error();
                await mutate();
                setFailed(false);
                setMessage("Home Assistant disconnected.");
              } catch {
                setFailed(true);
                setMessage("Could not disconnect.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <Trash2 size={19} />
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert" className="inline-error">
          Could not load the connection.
        </p>
      ) : !data ? (
        <p role="status">Loading connection…</p>
      ) : (
        <>
          {data.connected ? (
            <>
              <div
                className={`integration-status-card${cameraError ? " needs-attention" : ""}`}
              >
                <CheckCircle2 size={25} />
                <div>
                  <strong>
                    {cameraError
                      ? "Connection needs attention"
                      : data.canManage && !cameras
                        ? "Checking connection…"
                        : "Connected"}
                  </strong>
                  <span>
                    {cameraError
                      ? "Check the connection and token."
                      : cameras
                        ? `${cameras.cameras.length} cameras available`
                        : "Home Assistant is configured."}
                  </span>
                  {data.url && <small>{data.url}</small>}
                </div>
              </div>
              {data.canManage && (
                <div className="actions">
                  <Button variant="outline" onClick={onAdd}>
                    <Plus size={16} /> Choose cameras
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSession((n) => n + 1);
                      setMessage("");
                      setFailed(false);
                      edit.current?.showModal();
                    }}
                  >
                    <Pencil size={16} /> Edit connection
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <p>
                Connect Home Assistant to choose cameras. This connection is
                optional.
              </p>
              {data.canManage ? (
                form
              ) : (
                <p>A household owner or admin can create the connection.</p>
              )}
            </>
          )}
        </>
      )}
      {message && !failed && (
        <p role="status" className="integration-message">
          {message}
        </p>
      )}
      {message && failed && (
        <p role="alert" className="inline-error">
          {message}
        </p>
      )}
      <dialog
        ref={edit}
        className="move-photo-dialog integration-edit-dialog"
        aria-label="Edit Home Assistant connection"
      >
        <h2>Edit connection</h2>
        {data?.connected && form}
      </dialog>
    </section>
  );
}
