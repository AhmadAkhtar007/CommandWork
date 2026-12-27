// Prints a local HTML file to PDF in a hidden, sandboxed window. Called by the broker for the agent's save_pdf tool.
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export function createPdfPrinter(BrowserWindow) {
  return async function printPdf({ html, pdf } = {}) {
    if (typeof html !== 'string' || !path.isAbsolute(html) || !/\.html?$/i.test(html) || !existsSync(html)) throw new Error('html must be the absolute path of an existing .html file.');
    if (typeof pdf !== 'string' || !path.isAbsolute(pdf) || !/\.pdf$/i.test(pdf)) throw new Error('pdf must be an absolute path ending in .pdf.');
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    try {
      await window.loadFile(html);
      // Let web fonts and images settle before printing.
      await window.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
      const data = await window.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
      await writeFile(pdf, data);
      return { pages: (data.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length };
    } finally {
      window.destroy();
    }
  };
}
