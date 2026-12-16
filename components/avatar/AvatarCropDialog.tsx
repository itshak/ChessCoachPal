"use client";
import {Slider} from "@ark-ui/react/slider";
import {Button} from "@/components/ui/button";
import {Dialog} from "@ark-ui/react/dialog";
import {Portal} from "@ark-ui/react/portal";
import {useTranslations} from "next-intl";

import { useCallback, useRef, useState } from "react";
import {
  AVATAR_CROP_VIEWPORT,
  AVATAR_OUTPUT_MIME,
  AVATAR_OUTPUT_QUALITY,
  AVATAR_OUTPUT_SIZE,
  AVATAR_ZOOM_MAX,
  AVATAR_ZOOM_MIN,
  AVATAR_ZOOM_STEP,
} from "@/lib/avatar/constants";

type Props = {
  /** Object URL (URL.createObjectURL) for the source image. */
  src: string;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void | Promise<void>;
  busy?: boolean;
  returnFocus?: () => HTMLElement | null;
};

/**
 * Square crop with an inscribed circle overlay so the circular avatar
 * result is visible while framing.
 */
function isSafeCropSrc(value: string): boolean {
  // The picker always passes URL.createObjectURL output; anything else
  // (data:, http:, javascript:) is refused rather than rendered.
  return value.startsWith("blob:");
}

export function AvatarCropDialog({ src, onCancel, onConfirm, busy = false, returnFocus }: Props) {
  const t=useTranslations("avatarCrop");
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);

  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(AVATAR_ZOOM_MIN);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);
  // Crop UI only accepts blob:/data:image/ URLs from createObjectURL / file pick.
  const safeSrc = isSafeCropSrc(src) ? src : undefined;

  const coverScale =
    natural == null
      ? 1
      : Math.max(
          AVATAR_CROP_VIEWPORT / natural.w,
          AVATAR_CROP_VIEWPORT / natural.h
        );
  const scale = coverScale * zoom;
  const drawnW = natural ? natural.w * scale : 0;
  const drawnH = natural ? natural.h * scale : 0;

  const clampPan = useCallback(
    (x: number, y: number, nextZoom = zoom) => {
      if (!natural) return { x: 0, y: 0 };
      const nextScale = coverScale * nextZoom;
      const w = natural.w * nextScale;
      const h = natural.h * nextScale;
      const maxX = Math.max(0, (w - AVATAR_CROP_VIEWPORT) / 2);
      const maxY = Math.max(0, (h - AVATAR_CROP_VIEWPORT) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, x)),
        y: Math.min(maxY, Math.max(-maxY, y)),
      };
    },
    [coverScale, natural, zoom]
  );

  function onPointerDown(e: React.PointerEvent) {
    if (busy || exporting) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originPanX: pan.x,
      originPanY: pan.y,
    };
  }

  function onPointerMove(e: React.PointerEvent) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setPan(clampPan(drag.originPanX + dx, drag.originPanY + dy));
  }

  function onPointerUp(e: React.PointerEvent) {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  }

  async function handleConfirm() {
    if (!natural || busy || exporting) return;
    setExporting(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_OUTPUT_SIZE;
      canvas.height = AVATAR_OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error(t("noCanvas"));

      const left = AVATAR_CROP_VIEWPORT / 2 + pan.x - drawnW / 2;
      const top = AVATAR_CROP_VIEWPORT / 2 + pan.y - drawnH / 2;
      const sx = (0 - left) / scale;
      const sy = (0 - top) / scale;
      const sw = AVATAR_CROP_VIEWPORT / scale;
      const sh = AVATAR_CROP_VIEWPORT / scale;

      ctx.drawImage(
        imgRef.current!,
        sx,
        sy,
        sw,
        sh,
        0,
        0,
        AVATAR_OUTPUT_SIZE,
        AVATAR_OUTPUT_SIZE
      );

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, AVATAR_OUTPUT_MIME, AVATAR_OUTPUT_QUALITY);
      });
      if (!blob) throw new Error(t("encodeFailed"));
      await onConfirm(blob);
    } finally {
      setExporting(false);
    }
  }

  const disabled = busy || exporting || !natural;

  return (
    <Dialog.Root open finalFocusEl={returnFocus} closeOnEscape={!busy&&!exporting} closeOnInteractOutside={!busy&&!exporting}
      onOpenChange={details=>{if(!details.open&&!busy&&!exporting)onCancel();}}>
      <Portal>
        <Dialog.Backdrop className="ccp-dialog-backdrop"/>
        <Dialog.Positioner className="ccp-dialog-positioner">
          <Dialog.Content className="ccp-dialog max-w-sm space-y-3">
            <Dialog.Title className="text-base font-semibold">{t("title")}</Dialog.Title>
            <Dialog.Description className="text-xs text-muted">{t("hint")}</Dialog.Description>
        <div
          className="relative mx-auto overflow-hidden touch-none select-none bg-surface-dim rounded-lg cursor-grab active:cursor-grabbing"
          style={{
            width: AVATAR_CROP_VIEWPORT,
            height: AVATAR_CROP_VIEWPORT,
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={safeSrc}
            alt=""
            draggable={false}
            className="absolute max-w-none pointer-events-none"
            style={{
              width: drawnW || undefined,
              height: drawnH || undefined,
              left: natural ? AVATAR_CROP_VIEWPORT / 2 + pan.x - drawnW / 2 : 0,
              top: natural ? AVATAR_CROP_VIEWPORT / 2 + pan.y - drawnH / 2 : 0,
              opacity: natural ? 1 : 0,
            }}
            onLoad={(e) => {
              const img = e.currentTarget;
              setNatural({ w: img.naturalWidth, h: img.naturalHeight });
              setZoom(AVATAR_ZOOM_MIN);
              setPan({ x: 0, y: 0 });
            }}
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(circle closest-side, transparent 99.5%, rgba(0,0,0,0.55) 100%)",
            }}
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/85 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.25)]"
            aria-hidden
          />
        </div>

        <Slider.Root value={[zoom]} min={AVATAR_ZOOM_MIN} max={AVATAR_ZOOM_MAX}
          step={AVATAR_ZOOM_STEP} disabled={disabled}
          onValueChange={details=>{
            const next=details.value[0];
            setZoom(next);
            setPan(p=>clampPan(p.x,p.y,next));
          }} className="flex items-center gap-3 text-sm">
          <Slider.Label className="text-muted shrink-0">{t("zoom")}</Slider.Label>
          <Slider.Control className="ccp-ark-slider-control">
            <Slider.Track className="ccp-ark-slider-track"><Slider.Range className="ccp-ark-slider-range"/></Slider.Track>
            <Slider.Thumb index={0} className="ccp-ark-slider-thumb"><Slider.HiddenInput/></Slider.Thumb>
          </Slider.Control>
        </Slider.Root>

        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button" variant="secondary" size="sm"
            disabled={busy || exporting}
            onClick={onCancel}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button" size="sm"
            disabled={disabled}
            onClick={() => void handleConfirm()}
          >
            {busy||exporting?t("saving"):t("use")}
          </Button>
        </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
