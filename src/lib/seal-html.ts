// The page may run its own scripts and inline styles, but nothing else: no network, no other files, no
// reaching the app. Pictures and fonts load only when they are embedded in the file.
const SEAL = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">`;

export function sealHtml(html: string) {
  const head = /<head[^>]*>/i.exec(html);
  return head ? html.slice(0, head.index + head[0].length) + SEAL + html.slice(head.index + head[0].length) : SEAL + html;
}
