import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AcpSession } from './acp.mjs';
import { grantCovers, normalizeAccess } from './approvals.mjs';

const chat = 'C:\\Users\\me\\Chats\\one';
const outside = (path, kind = 'edit') => ({ _meta: { risk: { kind: 'outside-workspace' } }, toolCall: { kind, title: 'write_file', locations: [{ path }] } });

test('the chat folder needs no access; outside folders and apps are kept', () => {
  assert.deepEqual(normalizeAccess({ apps: ['gmail', 'gmail'], folders: [chat + '\\sub', 'C:\\Users\\me\\Downloads', 'relative'] }, chat),
    { apps: ['gmail'], folders: ['C:\\Users\\me\\Downloads'] });
});

test('a grant covers its folders and apps, never deletes', () => {
  const grant = { apps: ['gmail'], folders: ['C:\\Users\\me\\Downloads'] };
  assert.equal(grantCovers(grant, outside('C:\\Users\\me\\Downloads\\a.xlsx')), true);
  assert.equal(grantCovers(grant, outside('C:\\Users\\me\\Documents\\a.xlsx')), false);
  assert.equal(grantCovers(grant, { _meta: { risk: { kind: 'ask-rule' } }, toolCall: { title: 'mcp__gmail__send' } }), true);
  assert.equal(grantCovers(grant, { _meta: { risk: { kind: 'ask-rule' } }, toolCall: { title: 'mcp__slack__post' } }), false);
  assert.equal(grantCovers(grant, { _meta: { risk: { kind: 'destructive-command' } }, toolCall: { kind: 'execute', rawInput: { cwd: 'C:\\Users\\me\\Downloads' } } }), false);
});

test('Copilot shows one access card and answers the agent with the choice', async () => {
  const session = new AcpSession(chat, {});
  const cards = [];
  session.on('permission', card => cards.push(card));
  const asked = session.requestAccess({ apps: ['gmail'], folders: ['C:\\Users\\me\\Downloads'] });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].kind, 'access');
  assert.deepEqual(cards[0].access, { apps: ['gmail'], folders: ['C:\\Users\\me\\Downloads'] });
  session.respond(cards[0].id, 'chat');
  assert.deepEqual(await asked, { granted: true });
  const declined = session.requestAccess({ apps: ['slack'] });
  session.respond(cards[1].id, 'reject');
  assert.deepEqual(await declined, { granted: false });
  session.close();
});

test('nothing outside the chat means no card', async () => {
  const session = new AcpSession(chat, {});
  let shown = false;
  session.on('permission', () => { shown = true; });
  assert.deepEqual(await session.requestAccess({ folders: [chat] }), { granted: true });
  assert.equal(shown, false);
  session.close();
});
