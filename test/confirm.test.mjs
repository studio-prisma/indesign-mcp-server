/**
 * Destructive operations are confirmed by the user (audit 2026-11-03, ID-5).
 *
 * The confirmation used to be a tool argument that the model set itself. These
 * tests connect a real MCP client to the server and check who gets asked, what
 * the question says, and that every answer except a clear yes - including no
 * answer and a client that cannot ask - leaves InDesign untouched.
 */

import './allow-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { loadServer } from './harness.mjs';
import { displayText } from '../lib/confirm.js';

const HOME = fs.realpathSync.native(os.homedir());
const inHome = (name) => path.join(HOME, name);

// Every destructive tool, with arguments that would otherwise go through.
// confirmDestructive is what a model that knows older versions still sends.
const DESTRUCTIVE = [
  ['save_document', { filePath: inHome('confirm-test.indd') }],
  ['close_document', {}],
  ['close_document', { save: true }],
  ['delete_page', { pageIndex: 1 }],
  ['delete_object', { objectIndex: 0 }],
  ['call_method', { target: { kind: 'pageItem', objectIndex: 0 }, method: 'remove' }],
  ['call_method', { target: { kind: 'pageItem', objectIndex: 0 }, method: ['remove'] }],
  ['export_pdf', { filePath: inHome('confirm-test.pdf') }],
  ['export_images', { folderPath: inHome('confirm-test') }],
  ['export_epub', { filePath: inHome('confirm-test.epub') }],
  ['export_idml', { filePath: inHome('confirm-test.idml') }],
  ['package_document', { folderPath: inHome('confirm-test') }],
  ['data_merge', { dataSourcePath: inHome('confirm-test.csv'), outputFolder: inHome('confirm-test') }],
];

/** Connect a client. answer: function answering a dialog, or null for a client without dialogs. */
async function connect(answer) {
  const { InDesignMCPServer, captured } = await loadServer();
  const server = new InDesignMCPServer();
  const client = new Client({ name: 'test', version: '1' },
    { capabilities: answer ? { elicitation: {} } : {} });
  const questions = [];
  if (answer) {
    client.setRequestHandler(ElicitRequestSchema, async (request, extra) => {
      questions.push(request.params);
      return answer(request.params, extra);
    });
  }
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.server.connect(a), client.connect(b)]);
  const before = captured.length;
  return {
    client, server, questions,
    scripts: () => captured.slice(before),
    call: (name, args, options) => client.callTool({ name, arguments: args }, undefined, options),
    close: () => client.close(),
  };
}

async function withUnconfirmed(value, fn) {
  const saved = process.env.INDESIGN_ALLOW_UNCONFIRMED;
  try {
    if (value === undefined) delete process.env.INDESIGN_ALLOW_UNCONFIRMED;
    else process.env.INDESIGN_ALLOW_UNCONFIRMED = value;
    return await fn();
  } finally {
    if (saved === undefined) delete process.env.INDESIGN_ALLOW_UNCONFIRMED;
    else process.env.INDESIGN_ALLOW_UNCONFIRMED = saved;
  }
}

test('ID-5: a client without dialogs cannot run a destructive tool', async () => {
  await withUnconfirmed(undefined, async () => {
    const c = await connect(null);
    for (const [name, args] of DESTRUCTIVE) {
      await assert.rejects(c.call(name, { ...args, confirmDestructive: true }),
        /needs a confirmation from the user/, `${name} ${JSON.stringify(args)} ran`);
    }
    assert.equal(c.scripts().length, 0, 'a script reached InDesign');
    await c.close();
  });
});

test('ID-5: the refusal does not tell the model how to get around it', async () => {
  await withUnconfirmed(undefined, async () => {
    const c = await connect(null);
    const e = await c.call('close_document', {}).then(() => null, (err) => err);
    assert.doesNotMatch(e.message, /INDESIGN_ALLOW_UNCONFIRMED|confirmDestructive/);
    await c.close();
  });
});

test('ID-5: the operator can accept unconfirmed operations, only with the value 1', async () => {
  for (const value of ['', '0', 'no', 'true', 'yes', ' 1']) {
    await withUnconfirmed(value, async () => {
      const c = await connect(null);
      await assert.rejects(c.call('close_document', {}), /needs a confirmation/,
        `${JSON.stringify(value)} switched the confirmation off`);
      await c.close();
    });
  }
  await withUnconfirmed('1', async () => {
    const c = await connect(null);
    for (const [name, args] of DESTRUCTIVE) await c.call(name, args);
    assert.equal(c.scripts().length, DESTRUCTIVE.length);
    await c.close();
  });
});

test('ID-5: the opt-out does not silence a client that can ask', async () => {
  await withUnconfirmed('1', async () => {
    const c = await connect(() => ({ action: 'decline' }));
    await assert.rejects(c.call('close_document', {}), /declined/);
    assert.equal(c.questions.length, 1);
    await c.close();
  });
});

test('ID-5: only a yes from the user runs the operation', async () => {
  for (const [action, outcome] of [['decline', /declined/], ['cancel', /did not confirm/]]) {
    const c = await connect(() => ({ action }));
    for (const [name, args] of DESTRUCTIVE) {
      await assert.rejects(c.call(name, { ...args, confirmDestructive: true }), outcome);
    }
    assert.equal(c.questions.length, DESTRUCTIVE.length);
    assert.equal(c.scripts().length, 0, `a script ran after ${action}`);
    await c.close();
  }

  const c = await connect(() => ({ action: 'accept', content: {} }));
  for (const [name, args] of DESTRUCTIVE) await c.call(name, args);
  assert.equal(c.questions.length, DESTRUCTIVE.length);
  assert.equal(c.scripts().length, DESTRUCTIVE.length);
  await c.close();
});

test('ID-5: a client that fails to answer counts as a no', async () => {
  const c = await connect(() => { throw new Error('no window'); });
  await assert.rejects(c.call('close_document', {}), /no answer to the confirmation/);
  assert.equal(c.scripts().length, 0);
  await c.close();
});

test('ID-5: a call cancelled while the dialog is open does nothing', async () => {
  const abort = new AbortController();
  const c = await connect(async () => {
    abort.abort();
    await new Promise((r) => setTimeout(r, 50));
    return { action: 'accept', content: {} };
  });
  await assert.rejects(c.call('close_document', {}, { signal: abort.signal }));
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(c.scripts().length, 0, 'the late yes was taken');
  // The queue is not stuck afterwards.
  await c.call('list_layers', {});
  assert.equal(c.scripts().length, 1);
  await c.close();
});

test('ID-5: no other call runs while a dialog is open', async () => {
  let seen;
  const c = await connect(async () => {
    await new Promise((r) => setTimeout(r, 50));
    seen = c.scripts().length;
    return { action: 'accept', content: {} };
  });
  await Promise.all([
    c.call('delete_object', { objectIndex: 3 }),
    c.call('arrange_object', { objectIndex: 3, position: 'front' }).catch(() => {}),
    c.call('list_layers', {}),
  ]);
  assert.equal(seen, 0, 'a call slipped in and could have shifted the index');
  await c.close();
});

test('ID-5: the question names the resolved target and the effect', async () => {
  const existing = path.join(fs.mkdtempSync(inHome('.confirm-test-')), 'old.pdf');
  fs.writeFileSync(existing, 'x');
  try {
    const c = await connect(() => ({ action: 'accept', content: {} }));
    await c.call('export_pdf', {
      filePath: path.join(path.dirname(existing), 'sub', '..', 'old.pdf'),
    });
    await c.call('export_pdf', { filePath: inHome('does-not-exist-yet.pdf') });
    await c.call('delete_object', { pageIndex: '2', objectIndex: 4 });
    const [over, fresh, object] = c.questions.map((q) => q.message);
    assert.ok(over.includes(existing), over);
    assert.match(over, /will be overwritten/);
    assert.match(fresh, /new file/);
    assert.match(object, /object 4 on page 3/);
    await c.close();
  } finally {
    fs.rmSync(path.dirname(existing), { recursive: true, force: true });
  }
});

test('ID-5: a call that would be refused anyway is refused without a question', async () => {
  const c = await connect(() => ({ action: 'accept', content: {} }));
  await assert.rejects(c.call('export_pdf', { filePath: inHome('x.cmd') }), /extension/);
  await assert.rejects(c.call('export_pdf', { filePath: path.join(HOME, '.ssh', 'x.pdf') }), /Access denied/);
  await assert.rejects(c.call('delete_page', { pageIndex: '0 and nothing else' }), /Invalid index/);
  assert.equal(c.questions.length, 0);
  await c.close();
});

test('ID-5: harmless calls are not asked about', async () => {
  const c = await connect(() => ({ action: 'decline' }));
  await c.call('list_layers', {});
  await c.call('call_method', { target: { kind: 'pageItem', objectIndex: 0 }, method: 'bringToFront' });
  assert.equal(c.questions.length, 0);
  await c.close();
});

test('ID-5: a file name cannot reshape the question', () => {
  assert.equal(displayText('a\nb\u202egnp.exe\u2028c'), 'a?b?gnp.exe?c');
  const long = displayText(`start${'x'.repeat(2000)}end`);
  assert.ok(long.length < 460);
  assert.match(long, /^start.*characters left out.*end$/);
});

test('ID-5: no tool offers a confirmation argument, and arguments may be absent', async () => {
  const c = await connect(() => ({ action: 'accept', content: {} }));
  const { tools } = await c.client.listTools();
  for (const tool of tools) {
    assert.doesNotMatch(JSON.stringify(tool), /confirmDestructive/, tool.name);
  }
  // Without the argument both take nothing at all.
  await c.call('close_document');
  await c.call('save_document');
  assert.equal(c.scripts().length, 2);
  await c.close();
});
