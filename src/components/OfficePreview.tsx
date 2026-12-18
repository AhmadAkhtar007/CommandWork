import { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Presentation,
  ExternalLink,
  Copy,
  Check,
  Search,
  ChevronLeft,
  ChevronRight,
  LayoutGrid
} from 'lucide-react';

type Office = { type: string; parts: { name: string; xml: string }[]; truncated: boolean; filePath?: string };

const elements = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS('*', name));
const text = (node: Element, name: string) => elements(node, name).map(item => item.textContent ?? '').join('');

export function OfficePreview({ data, onOpenNative }: { data: Office; filePath?: string; onOpenNative?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [activeSheet, setActiveSheet] = useState(0);
  const [activeSlide, setActiveSlide] = useState(0);
  const [slideGridView, setSlideGridView] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const parsed = useMemo(() => {
    return data.parts.map(part => ({
      ...part,
      document: new DOMParser().parseFromString(part.xml, 'application/xml'),
    }));
  }, [data.parts]);

  const strings = useMemo(() => {
    const part = parsed.find(p => p.name.endsWith('/sharedStrings.xml'));
    return part ? elements(part.document, 'si').map(item => text(item, 't')) : [];
  }, [parsed]);

  const sheets = useMemo(() => {
    return parsed.filter(part => !part.name.endsWith('/sharedStrings.xml'));
  }, [parsed]);

  function copyText() {
    let output = '';
    if (data.type === 'xlsx') {
      const currentPart = sheets[activeSheet];
      if (currentPart) {
        const rows = elements(currentPart.document, 'row');
        output = rows.map(row => {
          return elements(row, 'c').map(cell => {
            const val = text(cell, 'v') || text(cell, 't');
            return cell.getAttribute('t') === 's' ? strings[Number(val)] ?? '' : val;
          }).join('\t');
        }).join('\n');
      }
    } else {
      for (const part of sheets) {
        const paras = elements(part.document, 'p').map(item => text(item, 't')).filter(Boolean);
        output += paras.join('\n\n') + '\n\n';
      }
    }
    void navigator.clipboard.writeText(output.trim());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function copyMarkdownTable() {
    if (data.type !== 'xlsx') return;
    const currentPart = sheets[activeSheet];
    if (!currentPart) return;
    const rows = elements(currentPart.document, 'row');
    if (rows.length === 0) return;

    const matrix: string[][] = rows.slice(0, 50).map(row => {
      return elements(row, 'c').slice(0, 15).map(cell => {
        const val = text(cell, 'v') || text(cell, 't');
        const display = cell.getAttribute('t') === 's' ? strings[Number(val)] ?? '' : val;
        return display.replace(/\|/g, '\\|').trim();
      });
    });

    if (matrix.length === 0) return;
    const colCount = Math.max(...matrix.map(r => r.length));
    const header = matrix[0] || [];
    while (header.length < colCount) header.push('');

    const lines: string[] = [];
    lines.push(`| ${header.join(' | ')} |`);
    lines.push(`| ${new Array(colCount).fill('---').join(' | ')} |`);

    for (let i = 1; i < matrix.length; i++) {
      const row = matrix[i] || [];
      while (row.length < colCount) row.push('');
      lines.push(`| ${row.join(' | ')} |`);
    }

    void navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const TypeIcon = data.type === 'xlsx' ? FileSpreadsheet : data.type === 'pptx' ? Presentation : FileText;
  const typeLabel = data.type === 'xlsx' ? 'Spreadsheet Deliverable' : data.type === 'pptx' ? 'Slide Deck Presentation' : 'Executive Document';

  return (
    <div className="flex h-full flex-col text-text">
      {/* Top Deliverable Action Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent p-2.5 shadow-sm sm:mb-4 sm:gap-3 sm:p-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-accent/20 bg-accent/15 text-accent shadow-inner sm:size-9">
            <TypeIcon className="size-4 sm:size-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h3 className="truncate text-[12.5px] font-semibold text-text sm:text-[13px]">{typeLabel}</h3>
              <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-mutedtext">
                {data.type === 'xlsx' ? `${sheets.length} Sheet${sheets.length > 1 ? 's' : ''}` : `${sheets.length} Section${sheets.length > 1 ? 's' : ''}`}
              </span>
            </div>
            <p className="hidden truncate text-[11px] text-faint sm:block">
              {data.type === 'xlsx' ? 'Structured financial & data tables' : data.type === 'pptx' ? 'Executive presentation slides' : 'Structured report & strategy memo'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {data.type === 'xlsx' ? (
            <button
              type="button"
              onClick={copyMarkdownTable}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-mutedtext hover:bg-white/10 hover:text-text transition-colors"
            >
              {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
              <span>{copied ? 'Copied' : 'Copy MD Table'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={copyText}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-mutedtext hover:bg-white/10 hover:text-text transition-colors"
            >
              {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Text'}</span>
            </button>
          )}

          {onOpenNative && (
            <button
              type="button"
              onClick={onOpenNative}
              className="flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/20 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/30 transition-colors shadow-sm"
            >
              <ExternalLink className="size-3.5" />
              <span>Open in Desktop App</span>
            </button>
          )}
        </div>
      </div>

      {/* 1. SPREADSHEET VIEW */}
      {data.type === 'xlsx' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Sheet Switcher & Search Bar */}
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div className="flex gap-1 overflow-x-auto">
              {sheets.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveSheet(idx)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    activeSheet === idx
                      ? 'bg-accent/20 text-accent border border-accent/30'
                      : 'text-mutedtext hover:bg-white/5'
                  }`}
                >
                  Sheet {idx + 1}
                </button>
              ))}
            </div>

            <div className="relative w-48">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-3 text-mutedtext" />
              <input
                type="text"
                placeholder="Filter table rows..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full rounded-md border border-white/10 bg-black/40 py-1 pl-8 pr-2.5 text-xs outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Active Sheet Table */}
          {sheets[activeSheet] && (() => {
            const currentPart = sheets[activeSheet];
            const rows = elements(currentPart.document, 'row');
            const filteredRows = rows.filter(row => {
              if (!searchQuery.trim()) return true;
              const textContent = elements(row, 'c').map(cell => {
                const val = text(cell, 'v') || text(cell, 't');
                return cell.getAttribute('t') === 's' ? strings[Number(val)] ?? '' : val;
              }).join(' ').toLowerCase();
              return textContent.includes(searchQuery.toLowerCase());
            });

            return (
              <div className="cw-scroll flex-1 overflow-auto rounded-xl border border-white/10 bg-[#0d0d10] shadow-inner">
                <table className="w-full border-collapse text-left text-xs">
                  <tbody>
                    {filteredRows.slice(0, 100).map((row, rowIndex) => {
                      const cells = elements(row, 'c');
                      const isHeader = rowIndex === 0;
                      return (
                        <tr
                          key={rowIndex}
                          className={`${
                            isHeader
                              ? 'sticky top-0 bg-[#161619] font-semibold text-text shadow-sm border-b border-white/15'
                              : rowIndex % 2 === 0
                              ? 'bg-transparent'
                              : 'bg-white/[0.015]'
                          } border-b border-white/[0.05] hover:bg-white/[0.03] transition-colors`}
                        >
                          <td className="w-10 select-none border-r border-white/10 px-2.5 py-2 text-center font-mono text-[10px] text-faint">
                            {rowIndex + 1}
                          </td>
                          {cells.slice(0, 25).map((cell, cellIndex) => {
                            const val = text(cell, 'v') || text(cell, 't');
                            const display = cell.getAttribute('t') === 's' ? strings[Number(val)] ?? '' : val;
                            const isNumeric = !isNaN(Number(display)) && display.trim() !== '';
                            return (
                              <td
                                key={cellIndex}
                                className={`border-r border-white/[0.05] px-3.5 py-2 font-mono text-[12px] ${
                                  isHeader ? 'font-sans font-semibold text-text' :
                                  isNumeric ? 'text-right text-emerald-300/90' : 'text-zinc-300'
                                }`}
                              >
                                {display}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filteredRows.length > 100 && (
                  <p className="p-3.5 text-center text-xs text-mutedtext border-t border-white/10">
                    Showing first 100 rows. Click "Open in Desktop App" above to explore the complete workbook.
                  </p>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* 2. WORD DOCUMENT CANVAS (EDITORIAL READING VIEW) */}
      {data.type === 'docx' && (
        <div className="cw-scroll flex-1 overflow-auto rounded-2xl border border-white/10 bg-[#101012] p-8 shadow-inner">
          <div className="mx-auto max-w-[68ch] space-y-5">
            {sheets.map(part => {
              const paragraphs = elements(part.document, 'p').map(item => text(item, 't')).filter(Boolean);
              return paragraphs.map((para, idx) => {
                const isMainTitle = idx === 0 && para.length < 80;
                const isHeading = !isMainTitle && para.length < 75 && !para.endsWith('.') && !para.startsWith('•');

                if (isMainTitle) {
                  return (
                    <div key={idx} className="border-b border-white/15 pb-4 mb-6">
                      <span className="text-[11px] font-semibold tracking-wider text-accent uppercase">Executive Brief</span>
                      <h1 className="mt-1 text-2xl font-bold tracking-tight text-text leading-snug">
                        {para}
                      </h1>
                    </div>
                  );
                }

                if (isHeading) {
                  return (
                    <h2 key={idx} className="pt-4 pb-1 text-[16px] font-semibold tracking-tight text-text border-b border-white/[0.06]">
                      {para}
                    </h2>
                  );
                }

                if (para.startsWith('•') || para.startsWith('-') || para.startsWith('*')) {
                  return (
                    <div key={idx} className="flex items-start gap-3 pl-2 text-[14px] leading-relaxed text-zinc-300">
                      <span className="text-accent shrink-0 font-bold">•</span>
                      <span>{para.replace(/^[•\-*]\s*/, '')}</span>
                    </div>
                  );
                }

                return (
                  <p key={idx} className="text-[14px] leading-[1.75] text-zinc-300/90 font-sans">
                    {para}
                  </p>
                );
              });
            })}
          </div>
        </div>
      )}

      {/* 3. PRESENTATION SLIDE DECK (EXECUTIVE 16:9 SLIDE CANVAS) */}
      {data.type === 'pptx' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Deck Controls */}
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSlide(prev => Math.max(0, prev - 1))}
                disabled={activeSlide === 0 || slideGridView}
                className="rounded-md border border-white/10 p-1 text-mutedtext hover:bg-white/10 disabled:opacity-30"
                aria-label="Previous slide"
              >
                <ChevronLeft className="size-4" />
              </button>
              <span className="text-xs font-medium text-text">
                Slide {activeSlide + 1} of {sheets.length}
              </span>
              <button
                type="button"
                onClick={() => setActiveSlide(prev => Math.min(sheets.length - 1, prev + 1))}
                disabled={activeSlide === sheets.length - 1 || slideGridView}
                className="rounded-md border border-white/10 p-1 text-mutedtext hover:bg-white/10 disabled:opacity-30"
                aria-label="Next slide"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSlideGridView(prev => !prev)}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                slideGridView ? 'bg-accent/20 text-accent border border-accent/30' : 'text-mutedtext hover:bg-white/5'
              }`}
            >
              <LayoutGrid className="size-3.5" />
              <span>{slideGridView ? 'Slide View' : 'Grid Overview'}</span>
            </button>
          </div>

          {/* Slide Presentation Canvas */}
          {slideGridView ? (
            /* Grid View */
            <div className="cw-scroll grid flex-1 grid-cols-2 gap-4 overflow-auto p-2">
              {sheets.map((part, index) => {
                const paragraphs = elements(part.document, 'p').map(item => text(item, 't')).filter(Boolean);
                const title = paragraphs[0] || `Slide ${index + 1}`;
                return (
                  <button
                    key={part.name}
                    type="button"
                    onClick={() => {
                      setActiveSlide(index);
                      setSlideGridView(false);
                    }}
                    className={`flex aspect-[16/9] flex-col rounded-xl border p-4 text-left transition-all hover:border-accent/40 ${
                      activeSlide === index ? 'border-accent bg-[#18181e]' : 'border-white/10 bg-[#121215]'
                    }`}
                  >
                    <span className="text-[10px] font-semibold text-accent uppercase">Slide {index + 1}</span>
                    <h4 className="mt-2 line-clamp-2 text-xs font-semibold text-text">{title}</h4>
                  </button>
                );
              })}
            </div>
          ) : (
            /* Single Featured Slide Canvas */
            sheets[activeSlide] && (() => {
              const part = sheets[activeSlide];
              const paragraphs = elements(part.document, 'p').map(item => text(item, 't')).filter(Boolean);
              const title = paragraphs[0] || `Slide ${activeSlide + 1}`;
              const bullets = paragraphs.slice(1);

              return (
                <div className="flex flex-1 items-center justify-center p-4">
                  <div className="relative flex aspect-[16/9] w-full max-w-[850px] flex-col justify-between rounded-2xl border border-white/15 bg-gradient-to-br from-[#18181c] via-[#121215] to-[#0c0c0e] p-8 shadow-2xl">
                    {/* Slide Header */}
                    <div>
                      <div className="flex items-center justify-between border-b border-white/10 pb-3">
                        <span className="text-[11px] font-semibold tracking-wider text-accent uppercase">
                          Slide {activeSlide + 1}
                        </span>
                        <span className="text-[11px] text-faint">Executive Presentation</span>
                      </div>
                      <h2 className="mt-4 text-xl font-bold tracking-tight text-text leading-snug">
                        {title}
                      </h2>
                    </div>

                    {/* Slide Bullets */}
                    <div className="my-auto space-y-3 py-4">
                      {bullets.map((b, i) => (
                        <div key={i} className="flex items-start gap-3">
                          <span className="text-accent text-sm leading-relaxed font-bold">▪</span>
                          <span className="text-[13.5px] leading-relaxed text-zinc-300 font-sans">{b}</span>
                        </div>
                      ))}
                      {bullets.length === 0 && (
                        <p className="text-xs italic text-faint">Section title slide</p>
                      )}
                    </div>

                    {/* Slide Footer */}
                    <div className="flex items-center justify-between border-t border-white/10 pt-3 text-[10px] text-faint">
                      <span>CommandWork Synthesis</span>
                      <span>{activeSlide + 1} / {sheets.length}</span>
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}
