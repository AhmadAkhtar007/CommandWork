import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Grid2x2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

interface ImagePreviewProps {
  src: string;
  alt: string;
}

type ZoomMode = 'fit' | number;

const ZOOM_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3] as const;

export function ImagePreview({ src, alt }: ImagePreviewProps) {
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [checkerboard, setCheckerboard] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 600, h: 480 });
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const isCompact = viewportSize.w < 460;

  // A new image starts fitted and centred.
  const [shownSrc, setShownSrc] = useState(src);
  if (shownSrc !== src) {
    setShownSrc(src);
    setZoomMode('fit');
    setPan({ x: 0, y: 0 });
    setNaturalSize(null);
  }

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setViewportSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitScale = useMemo(() => {
    if (!naturalSize || naturalSize.w <= 0 || naturalSize.h <= 0) return 1;
    const availW = Math.max(120, viewportSize.w - 32);
    const availH = Math.max(120, viewportSize.h - 32);
    return Math.min(1, availW / naturalSize.w, availH / naturalSize.h);
  }, [naturalSize, viewportSize]);

  const effectiveScale = zoomMode === 'fit' ? fitScale : zoomMode;

  const stepZoom = (dir: 1 | -1) => {
    const current = effectiveScale;
    if (dir > 0) {
      const next = ZOOM_PRESETS.find(z => z > current + 0.04) ?? 3;
      setZoomMode(next);
    } else {
      const prev = [...ZOOM_PRESETS].reverse().find(z => z < current - 0.04) ?? 0.25;
      setZoomMode(prev);
      if (prev <= fitScale) setPan({ x: 0, y: 0 });
    }
  };

  const resetView = () => {
    setZoomMode('fit');
    setPan({ x: 0, y: 0 });
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = src;
    a.download = alt || 'image';
    a.click();
  };

  const canPan = zoomMode !== 'fit' && effectiveScale > fitScale;

  return (
    <section className="flex h-full min-h-[320px] flex-col overflow-hidden bg-surface text-text">
      {/* Slim Image Sub-Toolbar */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-surface px-3">
        <div className="flex min-w-0 items-center gap-2 text-[11px] text-faint tabular-nums">
          {naturalSize ? (
            <span>
              {naturalSize.w} × {naturalSize.h}
            </span>
          ) : (
            <span>Image</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-pressed={checkerboard}
            onClick={() => setCheckerboard(v => !v)}
            title="Toggle transparency grid"
            className={`flex size-7 items-center justify-center rounded-md border transition-colors ${
              checkerboard
                ? 'border-white/15 bg-white/10 text-text'
                : 'border-transparent text-mutedtext hover:bg-white/[0.06] hover:text-text'
            }`}
          >
            <Grid2x2 className="size-3.5" />
          </button>

          <div className="flex items-center rounded-md border border-white/[0.07] bg-white/[0.03] p-0.5">
            <button
              type="button"
              onClick={() => stepZoom(-1)}
              title="Zoom out"
              className="rounded p-1 text-mutedtext hover:bg-white/10 hover:text-text"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (zoomMode === 'fit') {
                  setZoomMode(1);
                } else {
                  resetView();
                }
              }}
              title="Toggle Fit / 100%"
              className={`${isCompact ? 'min-w-[38px]' : 'min-w-[46px]'} rounded px-1 py-0.5 text-[11px] font-medium text-text hover:bg-white/10 tabular-nums`}
            >
              {zoomMode === 'fit' ? 'Fit' : `${Math.round(effectiveScale * 100)}%`}
            </button>
            <button
              type="button"
              onClick={() => stepZoom(1)}
              title="Zoom in"
              className="rounded p-1 text-mutedtext hover:bg-white/10 hover:text-text"
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>

          {(zoomMode !== 'fit' || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={resetView}
              title="Reset view"
              className="flex size-7 items-center justify-center rounded-md text-mutedtext hover:bg-white/[0.06] hover:text-text"
            >
              <RotateCcw className="size-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            title="Download image"
            className="flex size-7 items-center justify-center rounded-md text-mutedtext hover:bg-white/[0.06] hover:text-text"
          >
            <Download className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Image Viewport */}
      <div
        ref={viewportRef}
        onPointerDown={e => {
          if (!canPan) return;
          setDragging(true);
          dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          if (!dragging || !dragStartRef.current) return;
          setPan({
            x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
            y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
          });
        }}
        onPointerUp={() => {
          setDragging(false);
          dragStartRef.current = null;
        }}
        onPointerCancel={() => {
          setDragging(false);
          dragStartRef.current = null;
        }}
        onDoubleClick={() => {
          if (zoomMode === 'fit') setZoomMode(1);
          else resetView();
        }}
        style={
          checkerboard
            ? {
                backgroundImage:
                  'linear-gradient(45deg, #18181b 25%, transparent 25%), linear-gradient(-45deg, #18181b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #18181b 75%), linear-gradient(-45deg, transparent 75%, #18181b 75%)',
                backgroundSize: '18px 18px',
                backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0',
                backgroundColor: '#101013',
              }
            : undefined
        }
        className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-canvas p-4 select-none ${
          canPan ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          onLoad={e => {
            const img = e.currentTarget;
            setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
          }}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${effectiveScale})`,
            transformOrigin: 'center center',
          }}
          className="max-h-none max-w-none rounded-lg border border-white/[0.07] shadow-[0_12px_36px_rgba(0,0,0,0.55)] transition-transform duration-100 ease-out"
        />
      </div>
    </section>
  );
}
