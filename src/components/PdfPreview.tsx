import { ownsShortcut } from '@/lib/shortcuts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  PanelLeft,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type PdfSource = string | Uint8Array;

interface PdfPreviewProps {
  src: PdfSource;
  fileName?: string;
  /** When embedded inside Workspace's artifact header, hides duplicate filename/outer border. */
  embedded?: boolean;
  onTextSelect?: (selectedText: string) => void;
  onOpenNative?: () => void;
  className?: string;
}

type ZoomMode = 'fit-width' | number;

const ZOOM_PRESETS = [0.75, 1, 1.25, 1.5, 2] as const;

interface SearchMatch {
  page: number;
  spanIndex: number;
}

function decodePdfDataUrl(dataUrl: string): Uint8Array | null {
  const marker = 'base64,';
  const idx = dataUrl.indexOf(marker);
  if (!dataUrl.startsWith('data:') || idx < 0) return null;
  const base64 = dataUrl.slice(idx + marker.length);
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function PdfPageCanvas({
  pdf,
  pageNumber,
  scale,
  searchQuery,
  activeMatch,
  onRegisterSpans,
  onMeasured,
}: {
  pdf: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  searchQuery: string;
  activeMatch: SearchMatch | null;
  onRegisterSpans: (page: number, count: number) => void;
  onMeasured?: (width: number, height: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [spansReady, setSpansReady] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    let textLayer: pdfjsLib.TextLayer | null = null;

    async function renderPage() {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;

      const baseViewport = page.getViewport({ scale: 1 });
      onMeasured?.(baseViewport.width, baseViewport.height);

      const viewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

      setSize({ width: viewport.width, height: viewport.height });

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTask = page.render({ canvasContext: ctx, viewport, canvas });
      await renderTask.promise;
      if (cancelled) return;

      const textContainer = textLayerRef.current;
      if (textContainer) {
        textContainer.innerHTML = '';
        textContainer.style.setProperty('--scale-factor', String(scale));
        const textContent = await page.getTextContent();
        if (cancelled) return;

        textLayer = new pdfjsLib.TextLayer({
          textContentSource: textContent,
          container: textContainer,
          viewport,
        });
        await textLayer.render();
        if (!cancelled) {
          setSpansReady(v => v + 1);
        }
      }
    }

    void renderPage().catch(err => {
      if (err?.name !== 'RenderingCancelledException') {
        console.error(`Failed to render PDF page ${pageNumber}:`, err);
      }
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
    };
  }, [pdf, pageNumber, scale, onMeasured]);

  useEffect(() => {
    const container = textLayerRef.current;
    if (!container) return;

    const spans = Array.from(container.querySelectorAll('span'));
    const q = searchQuery.trim().toLowerCase();
    let matchCount = 0;

    for (const span of spans) {
      span.classList.remove('pdf-find-highlight', 'pdf-find-highlight-active');
      if (!q) continue;
      const text = (span.textContent ?? '').toLowerCase();
      if (text.includes(q)) {
        const isActive =
          activeMatch?.page === pageNumber && activeMatch.spanIndex === matchCount;
        span.classList.add('pdf-find-highlight');
        if (isActive) {
          span.classList.add('pdf-find-highlight-active');
          span.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        }
        matchCount++;
      }
    }

    onRegisterSpans(pageNumber, matchCount);
  }, [searchQuery, activeMatch, pageNumber, spansReady, onRegisterSpans]);

  return (
    <div
      data-pdf-page={pageNumber}
      className="relative mx-auto shrink-0 overflow-hidden rounded-[6px] bg-white shadow-[0_12px_36px_rgba(0,0,0,0.55)] ring-1 ring-white/10"
      style={size ? { width: size.width, height: size.height } : undefined}
    >
      <canvas ref={canvasRef} className="block" />
      <div ref={textLayerRef} className="pdf-text-layer" />
    </div>
  );
}

function PdfThumbnail({
  pdf,
  pageNumber,
  active,
  onSelect,
}: {
  pdf: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  active: boolean;
  onSelect: (page: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const itemRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    async function renderThumb() {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;

      const base = page.getViewport({ scale: 1 });
      const targetWidth = 104;
      const thumbScale = targetWidth / base.width;
      const viewport = page.getViewport({ scale: thumbScale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTask = page.render({ canvasContext: ctx, viewport, canvas });
      await renderTask.promise;
    }

    void renderThumb().catch(() => {});

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, pageNumber]);

  useEffect(() => {
    if (active) {
      itemRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [active]);

  return (
    <button
      ref={itemRef}
      type="button"
      data-thumbnail-page={pageNumber}
      onClick={() => onSelect(pageNumber)}
      className={`group flex w-full items-start gap-2 rounded-xl p-1.5 text-left transition-colors ${
        active ? 'bg-white/[0.11]' : 'hover:bg-white/[0.06]'
      }`}
    >
      <span
        className={`w-4 shrink-0 pt-0.5 text-right text-[11px] tabular-nums ${
          active ? 'font-semibold text-text' : 'text-faint group-hover:text-mutedtext'
        }`}
      >
        {pageNumber}
      </span>
      <div
        className={`overflow-hidden rounded-[5px] bg-white shadow-md transition-all ${
          active
            ? 'ring-2 ring-accent/90'
            : 'ring-1 ring-white/15 opacity-85 group-hover:opacity-100'
        }`}
      >
        <canvas ref={canvasRef} className="block" />
      </div>
    </button>
  );
}

export function PdfPreview({
  src,
  fileName = 'document.pdf',
  embedded = false,
  onTextSelect,
  onOpenNative,
  className = '',
}: PdfPreviewProps) {
  const [pdf, setPdf] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [thumbnailsOpen, setThumbnailsOpen] = useState(true);
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-width');
  const [containerWidth, setContainerWidth] = useState(720);
  const [basePageWidth, setBasePageWidth] = useState(612);

  const [findOpen, setFindOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pageMatchCounts, setPageMatchCounts] = useState<Record<number, number>>({});
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const prevCompactRef = useRef<boolean | null>(null);

  // A new file (or a retry) starts from a clean loading state.
  const loadKey = `${src}|${reloadNonce}`;
  const [shownLoad, setShownLoad] = useState(loadKey);
  if (shownLoad !== loadKey) {
    setShownLoad(loadKey);
    setLoading(true);
    setError(null);
    setPdf(null);
    setNumPages(0);
    setCurrentPage(1);
    setPageMatchCounts({});
  }

  const isCompact = containerWidth < 460;
  const isVeryNarrow = containerWidth < 340;

  // Load PDF document (decoding data URLs directly for Electron CSP reliability)
  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;


    async function load() {
      let source: { url: string } | { data: Uint8Array };
      if (typeof src === 'string') {
        const decoded = src.startsWith('data:') ? decodePdfDataUrl(src) : null;
        source = decoded ? { data: decoded } : { url: src };
      } else {
        source = { data: src.slice() };
      }

      loadingTask = pdfjsLib.getDocument(source);
      const doc = await loadingTask.promise;
      if (cancelled) {
        await loadingTask?.destroy();
        return;
      }
      loadedDoc = doc;
      setPdf(doc);
      setNumPages(doc.numPages);
      setLoading(false);
    }

    void load().catch(err => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Unable to load PDF document.');
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      void loadingTask?.destroy();
      void loadedDoc?.cleanup();
    };
  }, [src, reloadNonce]);

  // Track container width for Fit-Width scaling and responsive layout
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      setContainerWidth(w);
      const compact = w < 460;
      if (prevCompactRef.current !== compact) {
        prevCompactRef.current = compact;
        setThumbnailsOpen(!compact);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute effective scale (independent of thumbnail overlay state)
  const effectiveScale = useMemo(() => {
    if (zoomMode === 'fit-width') {
      const horizontalPadding = containerWidth < 460 ? 24 : 48;
      const available = Math.max(200, containerWidth - horizontalPadding);
      return Math.min(Math.max(available / basePageWidth, 0.32), 2.2);
    }
    return zoomMode;
  }, [zoomMode, containerWidth, basePageWidth]);

  // Track active page while scrolling
  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root || !numPages) return;

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const pageAttr = entry.target.getAttribute('data-pdf-page');
          if (!pageAttr) continue;
          ratios.set(Number(pageAttr), entry.intersectionRatio);
        }
        let bestPage = 1;
        let bestRatio = -1;
        for (const [pg, ratio] of ratios.entries()) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestPage = pg;
          }
        }
        if (bestRatio > 0) setCurrentPage(bestPage);
      },
      { root, threshold: [0.1, 0.35, 0.6, 0.9] }
    );

    const nodes = root.querySelectorAll('[data-pdf-page]');
    nodes.forEach(node => observer.observe(node));

    return () => observer.disconnect();
  }, [numPages, effectiveScale]);

  // Ctrl+F shortcut inside viewer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!ownsShortcut(rootRef.current)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
      } else if (e.key === 'Escape' && findOpen) {
        setFindOpen(false);
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [findOpen]);

  const scrollToPage = useCallback((page: number) => {
    const target = scrollContainerRef.current?.querySelector(`[data-pdf-page="${page}"]`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setCurrentPage(page);
  }, []);

  const handleMeasured = useCallback((w: number) => {
    setBasePageWidth(prev => (Math.abs(prev - w) > 1 ? w : prev));
  }, []);

  const handleRegisterSpans = useCallback((page: number, count: number) => {
    setPageMatchCounts(prev => (prev[page] === count ? prev : { ...prev, [page]: count }));
  }, []);

  const allMatches = useMemo<SearchMatch[]>(() => {
    const list: SearchMatch[] = [];
    for (let p = 1; p <= numPages; p++) {
      const count = pageMatchCounts[p] ?? 0;
      for (let i = 0; i < count; i++) {
        list.push({ page: p, spanIndex: i });
      }
    }
    return list;
  }, [numPages, pageMatchCounts]);

  const activeMatch = allMatches.length > 0 ? allMatches[activeMatchIdx % allMatches.length] : null;

  const stepMatch = (dir: 1 | -1) => {
    if (allMatches.length === 0) return;
    setActiveMatchIdx(prev => (prev + dir + allMatches.length) % allMatches.length);
  };

  const stepZoom = (dir: 1 | -1) => {
    const current = effectiveScale;
    if (dir > 0) {
      const next = ZOOM_PRESETS.find(z => z > current + 0.04) ?? 2;
      setZoomMode(next);
    } else {
      const prev = [...ZOOM_PRESETS].reverse().find(z => z < current - 0.04) ?? 0.75;
      setZoomMode(prev);
    }
  };

  const handleDownload = () => {
    if (typeof src === 'string') {
      const a = document.createElement('a');
      a.href = src;
      a.download = fileName;
      a.click();
    } else {
      const blob = new Blob([src.slice()], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleTextSelection = () => {
    if (!onTextSelect) return;
    const text = window.getSelection()?.toString().trim() ?? '';
    if (text.length >= 3) onTextSelect(text.slice(0, 4000));
  };

  const pages = useMemo(() => Array.from({ length: numPages }, (_, i) => i + 1), [numPages]);

  return (
    <div ref={rootRef}
      className={`relative flex h-full min-h-[360px] flex-col overflow-hidden bg-surface text-text ${
        embedded ? '' : 'rounded-xl border border-white/[0.08]'
      } ${className}`}
    >
      {/* Slim PDF Control Bar */}
      <div
        className={`flex shrink-0 items-center justify-between gap-1.5 border-b border-white/[0.06] bg-surface px-2.5 sm:px-3 ${
          embedded ? 'h-9' : 'h-11'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setThumbnailsOpen(v => !v)}
            title={thumbnailsOpen ? 'Hide page thumbnails' : 'Show page thumbnails'}
            className={`flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
              thumbnailsOpen
                ? 'border-white/15 bg-white/10 text-text'
                : 'border-transparent text-mutedtext hover:bg-white/[0.06] hover:text-text'
            }`}
          >
            <PanelLeft className="size-3.5" />
          </button>

          {!embedded && !isCompact && (
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="flex size-5 shrink-0 items-center justify-center rounded bg-accent/15 text-accent">
                <FileText className="size-3" />
              </span>
              <span className="truncate text-xs font-medium text-text">{fileName}</span>
            </div>
          )}

          {numPages > 0 && (
            <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-white/[0.07] bg-white/[0.03] px-1 py-0.5 text-[11px] text-mutedtext tabular-nums">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => scrollToPage(currentPage - 1)}
                className="rounded p-0.5 hover:bg-white/10 hover:text-text disabled:opacity-30"
                aria-label="Previous page"
              >
                <ChevronLeft className="size-3" />
              </button>
              <span className="px-1 text-text">
                {currentPage}/{numPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= numPages}
                onClick={() => scrollToPage(currentPage + 1)}
                className="rounded p-0.5 hover:bg-white/10 hover:text-text disabled:opacity-30"
                aria-label="Next page"
              >
                <ChevronRight className="size-3" />
              </button>
            </div>
          )}
        </div>

        {/* Right Controls: Find, Zoom, Download, Open */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setFindOpen(v => !v);
              requestAnimationFrame(() => findInputRef.current?.focus());
            }}
            title="Find in PDF (Ctrl+F)"
            className={`flex size-7 items-center justify-center rounded-md border transition-colors ${
              findOpen
                ? 'border-white/15 bg-white/10 text-text'
                : 'border-transparent text-mutedtext hover:bg-white/[0.06] hover:text-text'
            }`}
          >
            <Search className="size-3.5" />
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
              onClick={() => setZoomMode(zoomMode === 'fit-width' ? 1 : 'fit-width')}
              title="Toggle Fit Width / 100%"
              className={`${isVeryNarrow ? 'min-w-[36px]' : 'min-w-[46px]'} rounded px-1 py-0.5 text-[11px] font-medium text-text hover:bg-white/10 tabular-nums`}
            >
              {zoomMode === 'fit-width' ? 'Fit' : `${Math.round(effectiveScale * 100)}%`}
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

          <button
            type="button"
            onClick={handleDownload}
            title="Download PDF"
            className="flex size-7 items-center justify-center rounded-md text-mutedtext hover:bg-white/[0.06] hover:text-text"
          >
            <Download className="size-3.5" />
          </button>

          {!embedded && onOpenNative && (
            <button
              type="button"
              onClick={onOpenNative}
              title="Open in default app"
              className="flex size-7 items-center justify-center rounded-md text-mutedtext hover:bg-white/[0.06] hover:text-text"
            >
              <ExternalLink className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Floating Find Bar */}
      {findOpen && (
        <div
          className={`absolute z-30 flex items-center gap-1.5 rounded-xl border border-white/15 bg-raised/95 px-2.5 py-1.5 shadow-2xl backdrop-blur-xl ${
            embedded ? 'top-11' : 'top-13'
          } ${isCompact ? 'inset-x-2.5' : 'right-4'}`}
        >
          <Search className="size-3.5 shrink-0 text-mutedtext" />
          <input
            ref={findInputRef}
            type="text"
            value={searchQuery}
            onChange={e => {
              setSearchQuery(e.target.value);
              setActiveMatchIdx(0);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') stepMatch(e.shiftKey ? -1 : 1);
            }}
            placeholder="Find in PDF..."
            className={`${isCompact ? 'min-w-0 flex-1' : 'w-40'} bg-transparent text-xs text-text placeholder:text-faint focus:outline-none`}
          />
          {searchQuery.trim() && (
            <span className="text-[11px] text-mutedtext tabular-nums">
              {allMatches.length > 0
                ? `${(activeMatchIdx % allMatches.length) + 1}/${allMatches.length}`
                : '0/0'}
            </span>
          )}
          <button
            type="button"
            onClick={() => stepMatch(-1)}
            disabled={allMatches.length === 0}
            className="rounded p-0.5 text-mutedtext hover:bg-white/10 hover:text-text disabled:opacity-30"
          >
            <ChevronUp className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => stepMatch(1)}
            disabled={allMatches.length === 0}
            className="rounded p-0.5 text-mutedtext hover:bg-white/10 hover:text-text disabled:opacity-30"
          >
            <ChevronDown className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFindOpen(false);
              setSearchQuery('');
            }}
            className="rounded p-0.5 text-mutedtext hover:bg-white/10 hover:text-text"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Main Viewport Area */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Floating Slide-Over Thumbnail Sidebar */}
        {pdf && (
          <aside
            aria-label="Page thumbnails"
            aria-hidden={!thumbnailsOpen}
            className={`absolute inset-y-3 start-3 z-20 flex flex-col rounded-2xl border border-white/[0.1] bg-raised/92 shadow-[0_18px_48px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all duration-200 ease-out ${
              isCompact ? 'w-[138px]' : 'w-[166px]'
            } ${
              thumbnailsOpen
                ? 'pointer-events-auto translate-x-0 opacity-100'
                : 'pointer-events-none -translate-x-[calc(100%+16px)] opacity-0'
            }`}
          >
            <div className="flex items-center justify-between px-3 py-2.5">
              <span className="text-xs font-medium text-text tabular-nums">
                {numPages} page{numPages === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                onClick={() => setThumbnailsOpen(false)}
                className="rounded-md p-1 text-mutedtext hover:bg-white/10 hover:text-text"
                title="Collapse thumbnails"
              >
                <PanelLeft className="size-3.5" />
              </button>
            </div>
            <div className="cw-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-2.5">
              {pages.map(pageNum => (
                <PdfThumbnail
                  key={pageNum}
                  pdf={pdf}
                  pageNumber={pageNum}
                  active={currentPage === pageNum}
                  onSelect={scrollToPage}
                />
              ))}
            </div>
          </aside>
        )}

        {/* Collapsed Floating Pill */}
        {pdf && !thumbnailsOpen && (
          <button
            type="button"
            onClick={() => setThumbnailsOpen(true)}
            className="absolute start-3 top-3 z-20 flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-raised/90 px-2.5 py-1.5 text-xs font-medium text-text shadow-lg backdrop-blur-xl hover:bg-white/[0.12]"
          >
            <PanelLeft className="size-3.5 text-mutedtext" />
            <span className="tabular-nums">
              {isVeryNarrow ? `${numPages}p` : `${numPages} page${numPages === 1 ? '' : 's'}`}
            </span>
          </button>
        )}

        {/* Scrollable PDF Pages */}
        <div
          ref={scrollContainerRef}
          onMouseUp={handleTextSelection}
          onKeyUp={handleTextSelection}
          className={`cw-scroll flex-1 overflow-auto bg-canvas py-4 sm:py-5 ${
            isCompact ? 'px-3' : 'px-5'
          }`}
        >
          {loading && (
            <div className="flex h-full min-h-[320px] items-center justify-center">
              <p className="text-xs text-faint">Rendering PDF…</p>
            </div>
          )}

          {error && (
            <div className="mx-auto mt-16 max-w-sm rounded-xl border border-danger/25 bg-danger/10 p-4 text-center">
              <p className="text-xs font-medium text-danger">Failed to load PDF</p>
              <p className="mt-1 text-[11px] text-mutedtext">{error}</p>
              <button
                type="button"
                onClick={() => setReloadNonce(n => n + 1)}
                className="mt-3 rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-text hover:bg-white/15"
              >
                Retry
              </button>
            </div>
          )}

          {!loading && !error && pdf && (
            <div className="flex flex-col items-center gap-5">
              {pages.map(pageNum => (
                <PdfPageCanvas
                  key={pageNum}
                  pdf={pdf}
                  pageNumber={pageNum}
                  scale={effectiveScale}
                  searchQuery={searchQuery}
                  activeMatch={activeMatch}
                  onRegisterSpans={handleRegisterSpans}
                  onMeasured={pageNum === 1 ? handleMeasured : undefined}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
