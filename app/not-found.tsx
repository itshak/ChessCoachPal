import Link from "next/link";
import {getTranslations} from "next-intl/server";
import { BrandMark } from "@/components/brand/BrandMark";
import { BRAND_ICON_SIZE } from "@/lib/ui-constants";

export default async function NotFound() {
  const t=await getTranslations("systemUi");
  return (
    <div data-public-not-found className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="text-center">
        <BrandMark
          size={BRAND_ICON_SIZE.panel}
          alt="ChessCoachPal"
          className="mx-auto mb-6"
        />
        <h1 className="text-2xl font-bold mb-2">{t("notFoundTitle")}</h1>
        <p className="text-muted mb-6">
          {t("notFoundIntro")}
        </p>
        <Link
          href="/"
          className="ccp-public-primary"
        >
          {t("goHome")}
        </Link>
      </div>
    </div>
  );
}
