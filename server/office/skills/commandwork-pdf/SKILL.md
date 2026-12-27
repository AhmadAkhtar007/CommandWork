---
name: commandwork-pdf
description: "Use this skill whenever you create a PDF: reports, briefs, handouts, invoices, one-pagers, letters or any file the user wants as .pdf. Write the document as one print-ready HTML file, then turn it into a PDF with the save_pdf tool. Never use Python, reportlab, LibreOffice or any install to make a PDF."
---

# Making a PDF

You make PDFs in two steps: write a print-ready HTML file, then call the `save_pdf` tool (from CommandWork) with absolute paths to the HTML file and the PDF to write. Nothing needs installing.

## 1. Plan before writing
- Decide the page size (A4 unless the user is in the US or Canada: then Letter), the sections, and roughly how many pages.
- Gather the real content first. Never leave placeholders like "Lorem ipsum", "[Company]" or "TBD".

## 2. Write the HTML
Save it next to where the PDF will go, named like the PDF (`report.html` → `report.pdf`). One file, no external requests: inline the CSS, embed images as data URIs or local files, use system fonts (`"Segoe UI", system-ui, Arial, sans-serif`; `Georgia, serif` for a classic look).

Start from this frame:

```html
<!doctype html><html><head><meta charset="utf-8"><title>Title</title><style>
@page { size: A4; margin: 18mm 16mm; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font: 10.5pt/1.5 "Segoe UI", system-ui, Arial, sans-serif; color: #1d1d1f; margin: 0; }
h1 { font-size: 24pt; margin: 0 0 6pt; } h2 { font-size: 15pt; margin: 18pt 0 6pt; } h3 { font-size: 12pt; margin: 12pt 0 4pt; }
h1, h2, h3 { break-after: avoid; } table, figure, .card { break-inside: avoid; }
table { width: 100%; border-collapse: collapse; } th, td { padding: 5pt 7pt; border-bottom: 1px solid #ddd; text-align: left; }
th { background: #f3f4f6; } td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
.page-break { break-before: page; }
</style></head><body>…</body></html>
```

Design rules:
- One accent color, used sparingly (headings rule, table header, key numbers). Body text near-black on white.
- Clear hierarchy: title, short summary up top, then sections. Short paragraphs, lists where it helps.
- Numbers right-aligned in tables, with units and consistent decimals.
- Charts: inline SVG you draw yourself (bars, lines, donuts), labeled, with readable text. No external chart libraries.
- A cover page only for documents over ~4 pages. Use `.page-break` to start major sections on a new page when it reads better.

## 3. Save the PDF
Call `save_pdf` with `{ "html": "<absolute path>.html", "pdf": "<absolute path>.pdf" }`. It prints exactly as the page is styled, backgrounds included, honoring `@page`.

## 4. Check before handing over
- The tool reports the page count. If it is far from your plan, something overflowed: fix the HTML and save again.
- Read the HTML back once for leftover placeholders, broken numbers or empty sections.
- Delete the HTML file afterwards unless the user asked for it. Then tell the user the PDF is ready, by file name. Don't describe the tools or steps you used.
