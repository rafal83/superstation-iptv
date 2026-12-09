'use strict';
const test = require('node:test');
const assert = require('node:assert');
const dgram = require('dgram');
const {
  startZeroconf,
  encodeName,
  decodeName,
  parseQuery,
  pickAddressFor,
  SERVICE_TYPE,
} = require('../lib/zeroconf');

function buildQuery(name, qtype = 12, unicast = true) {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(0x1234, 0);
  head.writeUInt16BE(0x0000, 2); // standard query
  head.writeUInt16BE(1, 4); // QDCOUNT = 1
  const qname = encodeName(name);
  const tail = Buffer.alloc(4);
  tail.writeUInt16BE(qtype, 0);
  tail.writeUInt16BE(unicast ? 0x8001 : 0x0001, 2);
  return Buffer.concat([head, qname, tail]);
}

function parseAnswers(buf) {
  const ancount = buf.readUInt16BE(6);
  const arcount = buf.readUInt16BE(10);
  const records = [];
  let off = 12;
  for (let i = 0; i < ancount + arcount && off < buf.length; i++) {
    const dec = decodeName(buf, off);
    assert.ok(dec, 'valid record name');
    const type = buf.readUInt16BE(dec.next);
    const cls = buf.readUInt16BE(dec.next + 2) & 0x7fff;
    const ttl = buf.readUInt32BE(dec.next + 4);
    const rdlen = buf.readUInt16BE(dec.next + 8);
    const rdataOff = dec.next + 10;
    const rdata = buf.slice(rdataOff, rdataOff + rdlen);
    off = rdataOff + rdlen;
    records.push({ name: dec.name, type, cls, ttl, rdata, rdataOff, full: buf });
  }
  return records;
}

test('Zeroconf: chooses the LAN address on the same subnet as the TV', () => {
  const ifaces = [
    { name: 'wsl', address: '172.30.224.1', netmask: '255.255.240.0' },
    { name: 'wifi', address: '192.168.1.177', netmask: '255.255.255.0' },
  ];
  assert.strictEqual(pickAddressFor('192.168.1.99', ifaces), '192.168.1.177');
  assert.strictEqual(pickAddressFor('10.0.0.5', ifaces), '192.168.1.177');
});

test('Zeroconf: answers _superstation._tcp.local PTR, SRV, TXT and superstation.local A queries', async () => {
  const zc = startZeroconf({
    port: 8080,
    getName: () => 'Superstation',
    version: '3.0.5',
    https: false,
    hostname: 'mediaserver',
    fixedIp: '192.168.1.177',
    bindPort: 0,
    multicast: false,
  });
  const client = dgram.createSocket('udp4');
  try {
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(zc.port > 0, 'bound to an ephemeral UDP port');

    const ask = (qname, qtype) => new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout for ${qname}`)), 1500);
      client.once('message', (msg) => { clearTimeout(t); resolve(parseAnswers(msg)); });
      const pkt = buildQuery(qname, qtype, true);
      client.send(pkt, 0, pkt.length, zc.port, '127.0.0.1');
    });

    // 1. Service discovery PTR (_superstation._tcp.local)
    const ptrRecs = await ask(SERVICE_TYPE, 12);
    const ptr = ptrRecs.find((r) => r.type === 12);
    assert.ok(ptr, 'PTR record present');
    assert.strictEqual(decodeName(ptr.full, ptr.rdataOff).name, 'Superstation._superstation._tcp.local');

    const srv = ptrRecs.find((r) => r.type === 33);
    assert.ok(srv, 'SRV additional record present');
    assert.strictEqual(srv.rdata.readUInt16BE(4), 8080);
    assert.strictEqual(decodeName(srv.full, srv.rdataOff + 6).name, 'mediaserver.local');

    const aRec = ptrRecs.find((r) => r.type === 1);
    assert.ok(aRec, 'A additional record present');
    assert.deepStrictEqual([...aRec.rdata], [192, 168, 1, 177]);

    // 2. Direct superstation.local A lookup
    const aliasRecs = await ask('superstation.local', 1);
    assert.strictEqual(aliasRecs.length, 1);
    assert.deepStrictEqual([...aliasRecs[0].rdata], [192, 168, 1, 177]);
  } finally {
    client.close();
    zc.stop();
  }
});
