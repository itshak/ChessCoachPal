"use client";

import {ArkButton} from "@/components/ui/ark-controls";
import { useState } from "react";
import {Popover} from "@ark-ui/react/popover";
import {Portal} from "@ark-ui/react/portal";
import {Switch} from "@ark-ui/react/switch";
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
  const isDark = theme === "dark";
  const accountActive = pathname.startsWith("/account");
  const helpActive = pathname.startsWith("/help");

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
    <Popover.Root open={open} onOpenChange={details=>setOpen(details.open)}
      positioning={{placement:"bottom-end",gutter:8,fitViewport:true}} lazyMount unmountOnExit>
      <Popover.Trigger asChild><ArkButton
        type="button"
        aria-label={t("accountMenu")}
        aria-expanded={open}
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
      </ArkButton></Popover.Trigger>
      <Portal><Popover.Positioner className="ccp-ark-popover-positioner">
        <Popover.Content className="ccp-ark-popover w-72 py-1" aria-label={t("accountMenu")}>
          <div className="px-3 py-2.5 border-b border-border">
            <Popover.Title className="text-sm font-semibold truncate">{teacherName}</Popover.Title>
            <div className="text-[11px] text-muted">{t("teacherAccount")}</div>
          </div>

          <Link
            href="/account"
            onClick={() => setOpen(false)}
            className={`block px-3 py-2.5 text-sm transition-colors ${
              accountActive
                ? "bg-primary/10 text-primary"
                : "text-foreground hover:bg-surface-dim"
            }`}
          >
            {t("account")}
          </Link>

          <div className="px-3 py-2.5 border-b border-border"><LanguageSwitcher authenticated id="menu-language"/></div>
          <Switch.Root checked={isDark} onCheckedChange={()=>toggleTheme()} className="ccp-theme-switch px-3 py-2.5 text-sm">
            <Switch.Label>{t("darkMode")}</Switch.Label>
            <Switch.Control className="ccp-theme-switch-control"><Switch.Thumb className="ccp-theme-switch-thumb"/></Switch.Control>
            <Switch.HiddenInput role="switch" aria-checked={isDark}/>
          </Switch.Root>

          <Link
            href="/help"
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
                onClick={handleSignOut}
              className="w-full text-start px-3 py-2.5 text-sm text-foreground hover:bg-surface-dim cursor-pointer"
            >
              {t("signOut")}
            </ArkButton>
          </div>
        </Popover.Content>
      </Popover.Positioner></Portal>
    </Popover.Root>
  );
}

export function TeacherUtilities({teacherName,avatarUrl}:{teacherName:string;avatarUrl:string|null}){
  return <div className="ccp-teacher-utilities"><NotificationBell/><AccountMenu teacherName={teacherName} avatarUrl={avatarUrl}/></div>;
}
