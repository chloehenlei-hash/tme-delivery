import { getDocument, GlobalWorkerOptions } from './pdfjs/pdf.mjs';

GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.mjs', import.meta.url).href;

export async function readInvoice(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(data.subarray(0, 5)) !== '%PDF-') throw new Error('Choose an invoice or delivery order PDF.');
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  const task = getDocument({ data, isEvalSupported:false, useWorkerFetch:false, useSystemFonts:false });
  const lines = [];
  try {
    const document = await task.promise;
    for (let page = 0; page < Math.min(5, document.numPages); page++) {
      const sheet = await document.getPage(page + 1);
      const [left, , right] = sheet.view;
      const { items } = await sheet.getTextContent();
      let line;
      const finishLine = () => {
        const value = line.value.trim().replace(/\s+\d+\s+of\s+\d+$/i, '');
        if (value) lines.push({ page, x:(line.x - left) / (right - left), y:line.y, value });
        line = undefined;
      };
      for (const item of items) {
        if (!('str' in item)) continue;
        const [ , , , , x, y ] = item.transform;
        if (line && (Math.abs(y - line.y) > 1 || x - line.end > 12 || x + 1 < line.x)) {
          finishLine();
        }
        if (item.str.trim() || line) {
          if (!line) line = { x, y, end:x, value:'' };
          if (line.end + 1 < x && !line.value.endsWith(' ')) line.value += ' ';
          line.value += item.str;
          line.end = x + item.width;
        }
        if (item.hasEOL && line) finishLine();
      }
      if (line) finishLine();
    }
  } catch {
    lines.length = 0;
  } finally {
    await task.destroy();
  }
  return { hash, lines };
}
