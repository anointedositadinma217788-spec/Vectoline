// Request trust (server/trust.js): loopback only by default, private LAN
// addresses only with JIMOO_LAN=1, public hosts never.
import test from "node:test";
import assert from "node:assert/strict";
import { trustedRequest, isPrivateHost } from "./trust.js";

const req = (host, origin) => ({ headers: origin === undefined ? { host } : { host, origin } });

test("loopback host passes with or without a loopback origin", () => {
  assert.equal(trustedRequest(req("localhost:5173"), false), true);
  assert.equal(trustedRequest(req("127.0.0.1:8787", "http://localhost:5173"), false), true);
  assert.equal(trustedRequest(req("[::1]:5173", "http://[::1]:5173"), false), true);
});

test("foreign origin or host is rejected by default", () => {
  assert.equal(trustedRequest(req("localhost:5173", "https://evil.example"), false), false);
  assert.equal(trustedRequest(req("localhost:5173", "null"), false), false);
  assert.equal(trustedRequest(req("192.168.1.20:5173"), false), false);
  assert.equal(trustedRequest(req("192.168.1.20:5173", "http://192.168.1.20:5173"), false), false);
  assert.equal(trustedRequest({ headers: {} }, false), false);
});

test("JIMOO_LAN admits private addresses but not public ones", () => {
  assert.equal(trustedRequest(req("192.168.1.20:5173", "http://192.168.1.20:5173"), true), true);
  assert.equal(trustedRequest(req("10.0.0.7:5173"), true), true);
  assert.equal(trustedRequest(req("172.20.3.4:5173", "http://172.20.3.4:5173"), true), true);
  assert.equal(trustedRequest(req("my-laptop.local:5173"), true), true);
  assert.equal(trustedRequest(req("8.8.8.8:5173"), true), false);
  assert.equal(trustedRequest(req("192.168.1.20:5173", "https://evil.example"), true), false);
  assert.equal(trustedRequest(req("localhost:5173"), true), true);
});

test("isPrivateHost ranges", () => {
  assert.equal(isPrivateHost("172.15.0.1"), false);
  assert.equal(isPrivateHost("172.16.0.1"), true);
  assert.equal(isPrivateHost("172.31.255.255"), true);
  assert.equal(isPrivateHost("172.32.0.1"), false);
  assert.equal(isPrivateHost("169.254.1.1"), true);
  assert.equal(isPrivateHost("fd12:3456::1"), true);
  assert.equal(isPrivateHost("2001:db8::1"), false);
  assert.equal(isPrivateHost("example.com"), false);
  assert.equal(isPrivateHost(null), false);
});
