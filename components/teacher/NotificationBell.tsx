"use client";

import {ArkButton} from "@/components/ui/ark-controls";
import { useEffect, useState } from "react";
import {Popover} from "@ark-ui/react/popover";
import {Portal} from "@ark-ui/react/portal";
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
    <Popover.Root open={open} onOpenChange={details=>{setOpen(details.open);if(details.open)void load();}}
      positioning={{placement:"bottom-end",gutter:8,fitViewport:true}} lazyMount unmountOnExit>
      <Popover.Trigger asChild><ArkButton
        type="button"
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
      </ArkButton></Popover.Trigger>
      <Portal><Popover.Positioner className="ccp-ark-popover-positioner">
        <Popover.Content aria-label={t("title")} className="ccp-ark-popover w-80">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
            <Popover.Title className="text-sm font-semibold">{t("title")}</Popover.Title>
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
        </Popover.Content>
      </Popover.Positioner></Portal>
    </Popover.Root>
  );
}
