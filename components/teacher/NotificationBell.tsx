"use client";

import {ArkButton} from "@/components/ui/ark-controls";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {useLocale,useTranslations} from "next-intl";
import { useRouter } from "next/navigation";

type Notif = {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  read_at: string | null;
  created_at: string;
};

export function NotificationBell() {
  const t=useTranslations("bell"),locale=useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);

  async function load() {
    const res = await fetch("/api/notifications");
    if (!res.ok) return;
    const data = await res.json();
    setItems(data.notifications ?? []);
    setUnread(data.unreadCount ?? 0);
  }

  useEffect(() => {
    // Initial load is deferred a tick so the effect body itself stays free of
    // synchronous state updates (react-hooks/set-state-in-effect).
    const initial = setTimeout(() => void load(), 0);
    const id = setInterval(() => void load(), 60_000);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  async function markRead(id: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    void load();
  }

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    void load();
  }

  return (
    <div className="relative" ref={panelRef}>
      <ArkButton
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load();
        }}
        className="relative p-2 rounded-lg text-muted hover:text-foreground hover:bg-surface-dim cursor-pointer"
        aria-label={unread>0?t("unread",{count:unread}):t("title")}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute top-1 end-1 min-w-[1rem] h-4 px-1 rounded-full bg-error text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </ArkButton>

      {open && (
        // On a phone the bell sits well inside the right edge, because the
        // avatar and the menu button follow it. Anchoring a 320px panel to the
        // bell therefore pushed the panel past the left of the screen and off
        // view. Below md the panel is pinned to the viewport so it always fits;
        // from md up there is room for the anchored dropdown.
        <div
          role="dialog"
          aria-label={t("title")}
          className="fixed start-3 end-3 top-16 mt-1 md:absolute md:start-auto md:end-0 md:top-auto md:w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface shadow-lg z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
            <span className="text-sm font-semibold">{t("title")}</span>
            {unread > 0 && (
              <ArkButton
                type="button"
                onClick={() => void markAllRead()}
                className="text-xs text-primary hover:underline cursor-pointer"
              >
                {t("markAll")}
              </ArkButton>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="text-sm text-muted px-3 py-6 text-center">
                {t("empty")}
              </p>
            ) : (
              items.map((n) => (
                <ArkButton
                  key={n.id}
                  type="button"
                  className={`w-full text-start px-3 py-2.5 border-b border-border last:border-0 hover:bg-surface-dim cursor-pointer ${
                    n.read_at ? "" : "bg-primary/5"
                  }`}
                  onClick={() => {
                    void markRead(n.id);
                    setOpen(false);
                    if (n.href) {
                      router.push(n.href);
                    }
                  }}
                >
                  <div className="text-sm font-medium"><bdi dir="auto">{n.type==="welcome"?t("welcomeTitle"):n.title}</bdi></div>
                  {(n.type==="welcome"||n.body) && (
                    <div className="text-xs text-muted mt-0.5 whitespace-pre-wrap line-clamp-3">
                      <bdi dir="auto">{n.type==="welcome"?t("welcomeBody"):n.body}</bdi>
                    </div>
                  )}
                  <div className="text-[10px] text-muted mt-1">
                    {new Date(n.created_at).toLocaleString(locale)}
                  </div>
                </ArkButton>
              ))
            )}
          </div>
          <div className="px-3 py-2 border-t border-border text-[11px] text-muted">
            {t("emailIn")}{" "}
            <Link
              href="/account"
              className="text-primary hover:underline"
              onClick={() => setOpen(false)}
            >
              {t("accountSettings")}
            </Link>
            .
          </div>
        </div>
      )}
    </div>
  );
}
