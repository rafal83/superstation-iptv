'use strict';
/**
 * Zero-dependency Zeroconf (mDNS RFC 6762 + DNS-SD RFC 6763) responder for the local network.
 *
 * Announces `_superstation._tcp.local.` (and answers `superstation.local.`) on UDP 224.0.0.251:5353 so the Android TV
 * app and mDNS browsers (NsdManager, Bonjour, Avahi) find the server by name without typing its IP address.
 */
const dgram = require('dgram');
const os = require('os');

const MDNS_ADDR = '224.0.0.251';
const MDNS_PORT = 5353;

const TYPE_A = 1;
const TYPE_PTR = 12;
const TYPE_TXT = 16;
const TYPE_SRV = 33;
const TYPE_ANY = 255;

const CLASS_IN = 1;
const CLASS_FLUSH = 0x8001;

const SERVICE_ENUM = '_services._dns-sd._udp.local';
const SERVICE_TYPE = '_superstation._tcp.local';

function ipToInt(ip) {
  const p = String(ip || '').split('.').map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return null;
  return (((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0);
}

function cleanLabel(s, fallback) {
  const c = String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 -]/g, '')
    .trim()
    .slice(0, 60);
  return c || fallback;
}

function cleanHost(s) {
  const c = String(s || '')
    .split('.')[0]
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return c || 'superstation';
}

/** Encodes a dotted DNS name ("_superstation._tcp.local") into DNS wire labels. */
function encodeName(name) {
  const parts = String(name || '').replace(/\.$/, '').split('.').filter(Boolean);
  const bufs = [];
  for (const part of parts) {
    const b = Buffer.from(part, 'utf8').slice(0, 63);
    bufs.push(Buffer.from([b.length]), b);
  }
  bufs.push(Buffer.from([0]));
  return Buffer.concat(bufs);
}

/** Decodes a DNS wire name (with pointer compression) starting at `offset`. Returns { name, next } or null. */
function decodeName(buf, offset) {
  const labels = [];
  let pos = offset;
  let jumped = false;
  let next = offset;
  let hops = 0;
  while (pos < buf.length && hops++ < 64) {
    const len = buf[pos];
    if (len === 0) {
      if (!jumped) next = pos + 1;
      return { name: labels.join('.'), next };
    }
    if ((len & 0xc0) === 0xc0) {
      if (pos + 1 >= buf.length) return null;
      const ptr = ((len & 0x3f) << 8) | buf[pos + 1];
      if (!jumped) next = pos + 2;
      jumped = true;
      pos = ptr;
      continue;
    }
    if ((len & 0xc0) !== 0 || pos + 1 + len > buf.length) return null;
    labels.push(buf.slice(pos + 1, pos + 1 + len).toString('utf8'));
    pos += 1 + len;
  }
  return null;
}

function makeRecord(name, type, cls, ttl, rdata) {
  const n = encodeName(name);
  const head = Buffer.alloc(10);
  head.writeUInt16BE(type, 0);
  head.writeUInt16BE(cls, 2);
  head.writeUInt32BE(ttl >>> 0, 4);
  head.writeUInt16BE(rdata.length, 8);
  return Buffer.concat([n, head, rdata]);
}

function rdataPtr(target) {
  return encodeName(target);
}

function rdataSrv(port, target) {
  const h = Buffer.alloc(6);
  h.writeUInt16BE(0, 0); // priority
  h.writeUInt16BE(0, 2); // weight
  h.writeUInt16BE(port & 0xffff, 4);
  return Buffer.concat([h, encodeName(target)]);
}

function rdataTxt(entries) {
  const parts = [];
  for (const e of entries) {
    const b = Buffer.from(String(e), 'utf8').slice(0, 255);
    parts.push(Buffer.from([b.length]), b);
  }
  return parts.length ? Buffer.concat(parts) : Buffer.from([0]);
}

function rdataA(ip) {
  const p = String(ip).split('.').map(Number);
  return Buffer.from([p[0] & 255, p[1] & 255, p[2] & 255, p[3] & 255]);
}

function buildResponse(answers, additionals = []) {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(0, 0); // id = 0 for multicast mDNS
  head.writeUInt16BE(0x8400, 2); // QR=1 (response), AA=1 (authoritative)
  head.writeUInt16BE(0, 4); // QDCOUNT
  head.writeUInt16BE(answers.length, 6); // ANCOUNT
  head.writeUInt16BE(0, 8); // NSCOUNT
  head.writeUInt16BE(additionals.length, 10); // ARCOUNT
  return Buffer.concat([head, ...answers, ...additionals]);
}

/** Parses an incoming DNS query packet; returns null if it isn't a query. */
function parseQuery(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const id = buf.readUInt16BE(0);
  const flags = buf.readUInt16BE(2);
  if (flags & 0x8000) return null; // ignore responses
  const qdcount = buf.readUInt16BE(4);
  if (!qdcount) return null;
  const questions = [];
  let off = 12;
  for (let i = 0; i < qdcount && off < buf.length; i++) {
    const dec = decodeName(buf, off);
    if (!dec || dec.next + 4 > buf.length) break;
    const qtype = buf.readUInt16BE(dec.next);
    const qclass = buf.readUInt16BE(dec.next + 2);
    questions.push({
      name: dec.name.toLowerCase(),
      qtype,
      unicast: (qclass & 0x8000) !== 0,
      qclass: qclass & 0x7fff,
    });
    off = dec.next + 4;
  }
  return questions.length ? { id, questions } : null;
}

/** Active non-internal IPv4 LAN interfaces. */
function lanInterfaces({ inDocker = false } = {}) {
  const out = [];
  const all = os.networkInterfaces() || {};
  for (const [ifName, list] of Object.entries(all)) {
    for (const i of list || []) {
      if (!i || i.family !== 'IPv4' || i.internal || !i.address) continue;
      if (inDocker && /^172\.(1[6-9]|2\d|3[01])\./.test(i.address)) continue;
      out.push({ name: ifName, address: i.address, netmask: i.netmask || '255.255.255.0' });
    }
  }
  return out;
}

/** Chooses the local IPv4 address on the same subnet as `remoteIp`, or the best physical LAN address. */
function pickAddressFor(remoteIp, ifaces) {
  if (!ifaces.length) return '';
  const rem = ipToInt(remoteIp);
  if (rem !== null) {
    for (const i of ifaces) {
      const ip = ipToInt(i.address);
      const mask = ipToInt(i.netmask);
      if (ip !== null && mask !== null && ((ip & mask) >>> 0) === ((rem & mask) >>> 0)) return i.address;
    }
  }
  // Prefer 192.168.x.x or 10.x.x.x over virtual 172.16-31.x.x switches (WSL / Hyper-V) when unsure.
  const home = ifaces.find((i) => /^(192\.168\.|10\.)/.test(i.address));
  return (home || ifaces[0]).address;
}

/**
 * Starts the mDNS / DNS-SD responder.
 * opts: { port, getName: () => string, version, https: boolean, hostname?: string, inDocker?: boolean, bindPort?: number, multicast?: boolean }
 */
function startZeroconf(opts = {}) {
  const port = Number(opts.port) || 8080;
  const proto = opts.https ? 'https' : 'http';
  const version = String(opts.version || '1.0.0');
  const hostBase = cleanHost(opts.hostname || os.hostname());
  const hostFqdn = `${hostBase}.local`;
  const aliasFqdn = 'superstation.local';
  const bindPort = opts.bindPort !== undefined ? opts.bindPort : MDNS_PORT;
  const useMulticast = opts.multicast !== false;

  const currentName = () => cleanLabel(typeof opts.getName === 'function' ? opts.getName() : opts.name, 'Superstation');
  const instanceFqdn = () => `${currentName()}.${SERVICE_TYPE}`;

  const recordsForIp = (ip, ttl = 120) => {
    const inst = instanceFqdn();
    const brand = currentName();
    const txt = rdataTxt([
      'app=superstation',
      `name=${brand}`,
      `proto=${proto}`,
      `version=${version}`,
      'path=/',
    ]);
    return {
      inst,
      enumPtr: makeRecord(SERVICE_ENUM, TYPE_PTR, CLASS_IN, ttl ? 4500 : 0, rdataPtr(SERVICE_TYPE)),
      ptr: makeRecord(SERVICE_TYPE, TYPE_PTR, CLASS_IN, ttl ? 4500 : 0, rdataPtr(inst)),
      srv: makeRecord(inst, TYPE_SRV, CLASS_FLUSH, ttl, rdataSrv(port, hostFqdn)),
      txt: makeRecord(inst, TYPE_TXT, CLASS_FLUSH, ttl ? 4500 : 0, txt),
      aHost: makeRecord(hostFqdn, TYPE_A, CLASS_FLUSH, ttl, rdataA(ip)),
      aAlias: hostFqdn !== aliasFqdn ? makeRecord(aliasFqdn, TYPE_A, CLASS_FLUSH, ttl, rdataA(ip)) : null,
    };
  };

  let sock = null;
  let closed = false;
  const timers = [];

  const joined = new Set();
  const refreshMemberships = () => {
    if (!sock || closed || !useMulticast) return [];
    const ifaces = lanInterfaces({ inDocker: !!opts.inDocker });
    for (const i of ifaces) {
      if (joined.has(i.address)) continue;
      try {
        sock.addMembership(MDNS_ADDR, i.address);
        joined.add(i.address);
      } catch {}
    }
    return ifaces;
  };

  const announce = (ttl = 120) => {
    if (!sock || closed) return;
    const ifaces = useMulticast ? refreshMemberships() : lanInterfaces({ inDocker: !!opts.inDocker });
    for (const i of ifaces) {
      const r = recordsForIp(i.address, ttl);
      const ans = [r.enumPtr, r.ptr, r.srv, r.txt, r.aHost];
      if (r.aAlias) ans.push(r.aAlias);
      const pkt = buildResponse(ans);
      try {
        if (useMulticast) {
          try { sock.setMulticastInterface(i.address); } catch {}
          sock.send(pkt, 0, pkt.length, MDNS_PORT, MDNS_ADDR);
        }
      } catch {}
    }
  };

  const handleMessage = (msg, rinfo) => {
    if (!sock || closed) return;
    const q = parseQuery(msg);
    if (!q) return;
    const ifaces = lanInterfaces({ inDocker: !!opts.inDocker });
    const ip = opts.fixedIp || pickAddressFor(rinfo && rinfo.address, ifaces);
    if (!ip) return;

    const r = recordsForIp(ip, 120);
    const instLower = r.inst.toLowerCase();
    const answers = [];
    const additionals = [];
    let unicastOnly = true;

    for (const qu of q.questions) {
      if (qu.qclass !== CLASS_IN && qu.qclass !== TYPE_ANY) continue;
      const t = qu.qtype;
      const n = qu.name;
      if (n === SERVICE_ENUM && (t === TYPE_PTR || t === TYPE_ANY)) {
        answers.push(r.enumPtr);
        if (!qu.unicast) unicastOnly = false;
      } else if (n === SERVICE_TYPE && (t === TYPE_PTR || t === TYPE_ANY)) {
        answers.push(r.ptr);
        additionals.push(r.srv, r.txt, r.aHost);
        if (!qu.unicast) unicastOnly = false;
      } else if (n === instLower) {
        if (t === TYPE_SRV || t === TYPE_ANY) { answers.push(r.srv); additionals.push(r.aHost); }
        if (t === TYPE_TXT || t === TYPE_ANY) answers.push(r.txt);
        if (!qu.unicast) unicastOnly = false;
      } else if (n === hostFqdn && (t === TYPE_A || t === TYPE_ANY)) {
        answers.push(r.aHost);
        if (!qu.unicast) unicastOnly = false;
      } else if (r.aAlias && n === aliasFqdn && (t === TYPE_A || t === TYPE_ANY)) {
        answers.push(r.aAlias);
        if (!qu.unicast) unicastOnly = false;
      }
    }

    if (!answers.length) return;
    const dedupAdd = additionals.filter((x) => !answers.includes(x));
    const pkt = buildResponse([...new Set(answers)], [...new Set(dedupAdd)]);
    try {
      if (!useMulticast || unicastOnly || (rinfo && rinfo.port !== MDNS_PORT)) {
        sock.send(pkt, 0, pkt.length, rinfo.port, rinfo.address);
      } else {
        try { sock.setMulticastInterface(ip); } catch {}
        sock.send(pkt, 0, pkt.length, MDNS_PORT, MDNS_ADDR);
      }
    } catch {}
  };

  try {
    sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', () => {});
    sock.on('message', handleMessage);
    sock.bind(bindPort, '0.0.0.0', () => {
      if (closed || !sock) return;
      try { sock.unref(); } catch {}
      if (useMulticast) {
        try { sock.setMulticastTTL(255); } catch {}
        try { sock.setMulticastLoopback(true); } catch {}
        try { sock.addMembership(MDNS_ADDR); } catch {}
        refreshMemberships();
        announce(120);
        for (const delay of [1000, 3000]) {
          const tm = setTimeout(() => announce(120), delay);
          if (tm.unref) tm.unref();
          timers.push(tm);
        }
        const periodic = setInterval(() => announce(120), 60e3);
        if (periodic.unref) periodic.unref();
        timers.push(periodic);
      }
    });
  } catch {
    sock = null;
  }

  return {
    get port() { try { return sock ? sock.address().port : 0; } catch { return 0; } },
    announce,
    stop() {
      if (closed) return;
      closed = true;
      for (const tm of timers) { clearTimeout(tm); clearInterval(tm); }
      timers.length = 0;
      if (sock) {
        try { if (useMulticast) announce(0); } catch {}
        try { sock.close(); } catch {}
        sock = null;
      }
    },
  };
}

module.exports = {
  startZeroconf,
  encodeName,
  decodeName,
  parseQuery,
  pickAddressFor,
  SERVICE_TYPE,
  MDNS_ADDR,
  MDNS_PORT,
};
