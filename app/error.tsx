"use client";

import {ArkButton} from "@/components/ui/ark-controls";
import {useTranslations} from "next-intl";
import { BrandMark } from "@/components/brand/BrandMark";
import { BRAND_ICON_SIZE } from "@/lib/ui-constants";
import Link from "next/link";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t=useTranslations("systemUi");
  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="text-center">
        <BrandMark
          size={BRAND_ICON_SIZE.panel}
          alt="ChessCoachPal"
          className="mx-auto mb-6"
        />
        <h1 className="text-2xl font-bold mb-2">{t("errorTitle")}</h1>
        <p className="text-muted mb-6">
          {t("errorIntro")}
        </p>
        <div className="flex flex-wrap gap-3 justify-center">
          <ArkButton
            onClick={() => reset()}
            className="ccp-public-primary"
          >
            {t("tryAgain")}
          </ArkButton>
          <Link
            href="/"
            className="ccp-public-secondary"
          >
            {t("goHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}
