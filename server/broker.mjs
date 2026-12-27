/**
 * The local broker the browser and desktop helpers call: each request carries its chat's token, so a chat
 * only ever reaches its own tabs and windows.
 */
import { createServer } from 'node:http';

export async function createBroker({ browser, desktop, getSettings, printPdf, requestAccess }) {
  const broker = createServer(async (request, response) => {
    const binding = browser.bindingFor(request.headers.authorization);
    if (request.method !== 'POST' || !binding?.owner) { response.writeHead(403).end(); return; }
    try {
      let result;
      if (request.url?.startsWith('/desktop/')) {
        // Any chat may use the desktop, even while you look at another; each keeps its own window.
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 32000) throw new Error('Desktop request too large.');
        }
        const payload = body ? JSON.parse(body) : {};
        const op = request.url.slice('/desktop/'.length);
        if (!getSettings().desktop) throw new Error('Desktop control is turned off in Settings > Computer control. Tell the user; do not retry.');
        if (op === 'windows') result = await desktop.listWindows();
        else if (op === 'focus') result = await desktop.focusWindow(binding.owner, payload);
        else if (op === 'launch') result = await desktop.launchApp(binding.owner, payload?.app);
        else if (op === 'open') result = await desktop.openTarget(binding.owner, payload?.target);
        else if (op === 'read_ui') result = await desktop.readUi(binding.owner, payload);
        else if (op === 'control') result = await desktop.control(binding.owner, payload);
        else if (op === 'snapshot') result = await desktop.capture(binding.owner, true, payload);
        else if (op === 'action') result = await desktop.act(binding.owner, payload);
        else throw new Error('Unknown desktop action.');
      } else if (request.url === '/access') {
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 32000) throw new Error('Access request too large.');
        }
        result = await requestAccess(binding.owner, JSON.parse(body || '{}'));
      } else if (request.url === '/pdf') {
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 32000) throw new Error('PDF request too large.');
        }
        result = await printPdf(binding.owner, JSON.parse(body || '{}'));
      } else if (!getSettings().browser) {
        throw new Error('The browser is turned off in Settings > Computer control. Use web_search and web_fetch instead, or tell the user.');
      } else if (request.url === '/tabs') result = browser.tabsFor(binding.owner);
      else if (request.url === '/new') result = await browser.addTab(binding.owner);
      else if (request.url?.startsWith('/use/')) await browser.markAgentTab(binding.owner, request.url.slice(5));
      else if (request.url?.startsWith('/close/')) {
        const id = request.url.slice(7);
        if (browser.ownerOf(id) !== binding.owner) throw new Error('Unknown tab.');
        browser.closeTab(binding.owner, id);
      } else throw new Error('Unknown browser action.');
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(result ?? null));
    } catch (error) {
      response.writeHead(409, { 'Content-Type': 'application/json' }).end(JSON.stringify(error.message));
    }
  });
  await new Promise((resolve, reject) => {
    broker.once('error', reject);
    broker.listen(0, '127.0.0.1', resolve);
  });
  return { url: 'http://127.0.0.1:' + broker.address().port, close: () => broker.close() };
}
