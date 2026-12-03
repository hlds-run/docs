import assert from 'node:assert/strict';
import test from 'node:test';
import { extractGameMessages, gameMessageCatalogs } from './game-messages.mjs';

test('extracts direct registrations and sends without inventing fields', () => {
  const { messages } = extractGameMessages([['test.cpp', `
    // ignored = REG_USER_MSG("Fake", 2);
    void setup() {
      empty = REG_USER_MSG("Empty", 0);
      data = REG_USER_MSG("Data", sizeof(Packet));
    }
    void send() {
      MESSAGE_BEGIN(MSG_ONE, empty);
      MESSAGE_END();
      MESSAGE_BEGIN(MSG_ALL, data);
      WRITE_BYTE(1);
      if (extra) WRITE_STRING(value);
      write_extra();
      MESSAGE_END();
    }
  `]]);
  const [data, empty] = messages;
  assert.deepEqual(messages.map(x => x.name), ['Data', 'Empty']);
  assert.equal(data.registrations[0].bytes, null);
  assert.equal(data.registrations[0].expression, 'sizeof(Packet)');
  assert.deepEqual(data.sends[0].fields.map(f => [f.type, f.conditional]), [['byte', false], ['string', true]]);
  assert.equal(data.sends[0].complex, true);
  assert.deepEqual(empty.sends[0].fields, []);
  assert.equal(empty.sends[0].destination, 'MSG_ONE');
});

test('refuses to assign a direct send to an ambiguous registered variable', () => {
  const { messages, diagnostics } = extractGameMessages([['test.cpp', `
    void setup() {
      id = REG_USER_MSG("One", 1);
      id = REG_USER_MSG("Two", 2);
      ignored = REG_USER_MSG(dynamic_name, 0);
    }
    void send() {
      MESSAGE_BEGIN(MSG_ONE, id);
      WRITE_BYTE(1);
      MESSAGE_END();
    }
  `]]);
  assert.equal(messages.length, 2);
  assert(messages.every(message => message.sends.length === 0));
  assert.equal(diagnostics[0].reason, 'Unresolved registration arguments');
});

test('checks expected game differences and the three reviewed messages at the pinned revisions', () => {
  const [cs, hl] = gameMessageCatalogs();
  assert.equal(cs.sdk, 'regamedll');
  assert.equal(hl.sdk, 'hlsdk');
  const message = (catalog, name) => catalog.messages.find(message => message.name === name);
  const csDeath = message(cs, 'DeathMsg');
  const broadcast = csDeath.sends.find(send => send.destination === 'MSG_ALL');
  assert.deepEqual(broadcast.fields.slice(0, 4).map(f => f.type), ['byte', 'byte', 'byte', 'string']);
  assert(broadcast.fields.slice(4).every(f => f.conditional) && broadcast.fields.length > 4);
  assert.notDeepEqual(message(hl, 'DeathMsg').sends[0].fields.map(f => f.type), broadcast.fields.map(f => f.type));
  assert.equal(message(cs, 'ResetHUD').registrations[0].bytes, 0);
  assert.equal(message(hl, 'ResetHUD').registrations[0].bytes, 1);
  assert(message(cs, 'ResetHUD').sends.some(s => s.destination === 'MSG_ONE' && !s.fields.length));
  const teamSends = message(cs, 'TeamInfo').sends;
  assert(teamSends.some(s => s.destination === 'MSG_ONE'));
  assert(teamSends.some(s => s.destination === 'MSG_ALL'));
  assert(teamSends.every(s => s.fields.map(f => f.type).join() === 'byte,string'));
  assert(cs.sourceLink(csDeath.registrations[0]).includes(cs.revision + '/regamedll/dlls/client.cpp#L'));
  for (const catalog of [cs, hl]) {
    const keys = catalog.messages.map(message => message.name.toLowerCase());
    assert.equal(new Set(keys).size, keys.length, 'anchors must be unique within a game');
  }
});
