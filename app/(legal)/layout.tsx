import Link from "next/link";
import {getTranslations} from "next-intl/server";
import { notFound } from "next/navigation";
import {PublicDocumentFrame} from "@/components/public/PublicDocumentFrame";
import { getDeploymentMode } from "@/lib/entitlements";

/**
 * Legal pages exist only on the official hosted instance; a self-hosted
 * deployment is its own data controller and needs its own terms.
 */
export default async function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (getDeploymentMode() !== "hosted") notFound();
  const t=await getTranslations("legalLayout");

  return <PublicDocumentFrame footer={<nav className="flex flex-wrap items-center justify-center gap-4 text-sm text-muted">
    <Link href="/privacy" className="hover:text-foreground transition-colors">{t("privacy")}</Link>
    <Link href="/terms" className="hover:text-foreground transition-colors">{t("terms")}</Link>
  </nav>}>{children}</PublicDocumentFrame>;
}
