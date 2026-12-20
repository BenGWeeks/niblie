"use client";
import { useTranslate } from "@/components/language";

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
  const tr = useTranslate();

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
          if (!r.ok) throw Error(result.error ?? tr("Could not connect."));
          element.reset();
          edit.current?.close();
          await mutate();
          await reloadCameras();
          setMessage(
            tr(
              "Connection verified · {0} cameras available.",
              result.cameraCount,
            ),
          );
        } catch (e) {
          setFailed(true);
          setMessage(e instanceof Error ? e.message : tr("Could not connect."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        {tr("Home Assistant URL")}
        <input
          name="url"
          type="url"
          required
          defaultValue={data?.url ?? ""}
          placeholder="https://homeassistant.example.com"
        />
      </label>
      <label>
        {tr("Long-Lived Access Token")}
        <input
          name="token"
          type="password"
          required
          minLength={20}
          maxLength={8192}
          autoComplete="off"
          placeholder={
            data?.connected
              ? tr("Enter a new token to replace the connection")
              : tr("Paste your token")
          }
        />
      </label>
      <p className="muted">
        {tr(
          "Create a token in Home Assistant → your profile → Security. It is encrypted on this server and never returned after saving.",
        )}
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
            {tr("Cancel")}
          </Button>
        )}
        <Button disabled={busy}>
          {busy
            ? tr("Connecting…")
            : data?.connected
              ? tr("Update connection")
              : tr("Connect Home Assistant")}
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
            aria-label={tr("Disconnect Home Assistant")}
            title={tr("Disconnect Home Assistant")}
            disabled={busy}
            onClick={async () => {
              if (
                !window.confirm(
                  tr(
                    "Disconnect Home Assistant? Imported cameras will be kept, but their images will stop until you reconnect.",
                  ),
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
                setMessage(tr("Home Assistant disconnected."));
              } catch {
                setFailed(true);
                setMessage(tr("Could not disconnect."));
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
          {tr("Could not load the connection.")}
        </p>
      ) : !data ? (
        <p role="status">{tr("Loading connection…")}</p>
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
                      ? tr("Connection needs attention")
                      : data.canManage && !cameras
                        ? tr("Checking connection…")
                        : tr("Connected")}
                  </strong>
                  <span>
                    {cameraError
                      ? tr("Check the connection and token.")
                      : cameras
                        ? tr("{0} cameras available", cameras.cameras.length)
                        : tr("Home Assistant is configured.")}
                  </span>
                  {data.url && <small>{data.url}</small>}
                </div>
              </div>
              {data.canManage && (
                <div className="actions">
                  <Button variant="outline" onClick={onAdd}>
                    <Plus size={16} /> {tr("Choose cameras")}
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
                    <Pencil size={16} /> {tr("Edit connection")}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <p>
                {tr(
                  "Connect Home Assistant to choose cameras. This connection is optional.",
                )}
              </p>
              {data.canManage ? (
                form
              ) : (
                <p>
                  {tr("A household owner or admin can create the connection.")}
                </p>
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
        aria-label={tr("Edit Home Assistant connection")}
      >
        <h2>{tr("Edit connection")}</h2>
        {data?.connected && form}
      </dialog>
    </section>
  );
}
