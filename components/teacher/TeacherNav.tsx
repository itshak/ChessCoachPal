"use client";

import {ArkButton} from "@/components/ui/ark-controls";
import { useEffect, useRef, useState } from "react";
import {useTranslations} from "next-intl";
import {LanguageSwitcher} from "@/components/locale/LanguageSwitcher";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { releasePushSubscription } from "@/lib/push-client";
import { NotificationBell } from "@/components/teacher/NotificationBell";
import { useTeacherTheme } from "@/components/teacher/TeacherThemeProvider";
import { IosInstallHint } from "@/components/pwa/IosInstallHint";

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function AccountMenu({
  teacherName,
  avatarUrl,
}: {
  teacherName: string;
  avatarUrl: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("nav");
  const { theme, toggleTheme } = useTeacherTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const isDark = theme === "dark";
  const accountActive = pathname.startsWith("/account");
  const helpActive = pathname.startsWith("/help");

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function handleSignOut() {
    setOpen(false);
    // Release this device's subscription before the session ends: the DELETE is
    // authenticated, and a subscription must not outlive the teacher who made it.
    await releasePushSubscription();
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="relative" ref={rootRef}>
      <ArkButton
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t("accountMenu")}
        aria-expanded={open}
        aria-haspopup="menu"
        title={teacherName}
        data-tour="account"
        className={`flex items-center justify-center h-9 w-9 rounded-full text-xs font-semibold transition-colors cursor-pointer overflow-hidden ${
          open || accountActive
            ? avatarUrl
              ? "ring-2 ring-primary ring-offset-2 ring-offset-surface"
              : "bg-primary text-white"
            : avatarUrl
              ? "ring-1 ring-border hover:ring-primary/50"
              : "bg-surface-dim text-foreground hover:bg-border"
        }`}
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          initialsFromName(teacherName)
        )}
      </ArkButton>

      {open && (
        <div
          role="menu"
          className="absolute end-0 mt-2 w-64 rounded-xl border border-border bg-surface shadow-lg z-50 py-1 overflow-hidden"
        >
          <div className="px-3 py-2.5 border-b border-border">
            <div className="text-sm font-semibold truncate">{teacherName}</div>
            <div className="text-[11px] text-muted">{t("teacherAccount")}</div>
          </div>

          <Link
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`block px-3 py-2.5 text-sm transition-colors ${
              accountActive
                ? "bg-primary/10 text-primary"
                : "text-foreground hover:bg-surface-dim"
            }`}
          >
            {t("account")}
          </Link>

          <div className="px-3 py-2.5 border-b border-border"><LanguageSwitcher authenticated /></div>
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
            <span className="text-foreground">{t("darkMode")}</span>
            <ArkButton
              type="button"
              role="switch"
              aria-checked={isDark}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleTheme();
              }}
              className={`relative h-6 w-11 rounded-full transition-colors cursor-pointer shrink-0 ${
                isDark ? "bg-primary" : "bg-border"
              }`}
            >
              <span
                className={`absolute top-0.5 start-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  isDark ? "ltr:translate-x-5 rtl:-translate-x-5" : "translate-x-0"
                }`}
              />
            </ArkButton>
          </div>

          <Link
            href="/help"
            role="menuitem"
            data-tour="help"
            onClick={() => setOpen(false)}
            className={`block px-3 py-2.5 text-sm transition-colors ${
              helpActive
                ? "bg-primary/10 text-primary"
                : "text-foreground hover:bg-surface-dim"
            }`}
          >
            {t("help")}
          </Link>

          <IosInstallHint />

          <div className="border-t border-border mt-1 pt-1">
            <ArkButton
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              className="w-full text-start px-3 py-2.5 text-sm text-foreground hover:bg-surface-dim cursor-pointer"
            >
              {t("signOut")}
            </ArkButton>
          </div>
        </div>
      )}
    </div>
  );
}

export function TeacherUtilities({teacherName,avatarUrl}:{teacherName:string;avatarUrl:string|null}){
  return <div className="ccp-teacher-utilities"><NotificationBell/><AccountMenu teacherName={teacherName} avatarUrl={avatarUrl}/></div>;
}
