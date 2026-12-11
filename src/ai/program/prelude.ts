// The in-sandbox half of the kit bridge (runs INSIDE QuickJS, before the
// program). It turns host handles into ordinary-looking JS values:
//  - kit(...) returns a frozen facade: data props (w, h, u, m, cw, cx, cy,
//    pal, pair) plus one forwarding function per Kit method, and `objs`.
//  - every design object is a Proxy over a cached copy of its fields. Reads
//    come from the cache (refetched after any kit call that may have moved
//    things); writes go straight to the host object (set/delete traps), so
//    `card.h = …`, `o.y += d`, `d.repeat = {…}` work as in the direct build.
//    Nested values are frozen copies: assign the whole field to change one.
//  - `k.objs` is a Proxy over the host array: reads take a snapshot, and
//    mutating array methods (push/splice/pop/…) write the new order back.
// Wire format (both directions): JSON where undefined, non-finite numbers,
// handles, kits and plain objects are tagged ({$:"u"|"n"|"h"|"k"|"o"}), so
// `{ color: undefined }` stays different from `{}` exactly like in the kit.
// The raw bridge (`__vlHost`) is captured here and deleted from the global.
export const PRELUDE = String.raw`(function (host) {
  "use strict";
  var G = globalThis;
  var parse = JSON.parse, stringify = JSON.stringify;
  var ownKeys = Reflect.ownKeys, getOwnDesc = Reflect.getOwnPropertyDescriptor;
  var keys = Object.keys, define = Object.defineProperty, freeze = Object.freeze, isArray = Array.isArray;
  var P = Proxy, WM = WeakMap, M = Map;

  function call(op, payload) {
    var r = parse(host(op, stringify(payload)));
    if (r.e !== undefined) throw new Error(r.e);
    return r.v;
  }

  var epoch = 0;
  var stateOf = new WM(), proxies = new M();
  var kitIdOf = new WM(), kits = new M();
  var listIdOf = new WM(), lists = new M();

  function enc(v, d) {
    if (d > 32) throw new RangeError("value is nested too deeply to pass to the kit");
    if (v === undefined) return { $: "u" };
    if (v === null) return null;
    var t = typeof v;
    if (t === "boolean" || t === "string") return v;
    if (t === "number") return isFinite(v) ? v : { $: "n", v: String(v) };
    if (t === "function") return { $: "f" };
    if (t !== "object") return { $: "u" };
    var st = stateOf.get(v);
    if (st) return { $: "h", id: st.id };
    var kid = kitIdOf.get(v);
    if (kid !== undefined) return { $: "k", id: kid };
    var lid = listIdOf.get(v);
    if (lid !== undefined) return snapshot(lid).map(function (x) { return enc(x, d + 1); });
    var i;
    if (isArray(v)) {
      var a = [];
      for (i = 0; i < v.length; i++) a.push(enc(v[i], d + 1));
      return a;
    }
    var o = {}, ks = keys(v);
    for (i = 0; i < ks.length; i++) define(o, ks[i], { value: enc(v[ks[i]], d + 1), enumerable: true, writable: true, configurable: true });
    return { $: "o", v: o };
  }

  function dec(w) {
    if (w === null || typeof w !== "object") return w;
    if (isArray(w)) return w.map(dec);
    switch (w.$) {
      case "u": return undefined;
      case "n": return Number(w.v);
      case "h": return handle(w.id, w.d);
      case "k": return kitFacade(w);
      case "o": return plain(w.v);
    }
    return undefined;
  }

  function plain(src) {
    var o = {}, ks = keys(src);
    for (var i = 0; i < ks.length; i++) define(o, ks[i], { value: dec(src[ks[i]]), enumerable: true, writable: true, configurable: true });
    return o;
  }

  function deepFreeze(v) {
    if (v && typeof v === "object" && !stateOf.has(v) && !kitIdOf.has(v) && !Object.isFrozen(v)) {
      freeze(v);
      var ks = keys(v);
      for (var i = 0; i < ks.length; i++) deepFreeze(v[ks[i]]);
    }
    return v;
  }

  // ---- design-object handles
  function handle(id, d) {
    var p = proxies.get(id), st;
    if (p) st = stateOf.get(p);
    else {
      st = { id: id, t: {}, e: -1 };
      p = new P(st.t, traps(st));
      proxies.set(id, p);
      stateOf.set(p, st);
    }
    if (d !== undefined) load(st, d);
    return p;
  }

  function load(st, d) {
    var t = st.t, old = ownKeys(t), i;
    for (i = 0; i < old.length; i++) delete t[old[i]];
    var data = dec(d), ks = keys(data);
    for (i = 0; i < ks.length; i++) define(t, ks[i], { value: deepFreeze(data[ks[i]]), enumerable: true, writable: true, configurable: true });
    st.e = epoch;
  }

  function fresh(st) {
    if (st.e !== epoch) load(st, call("get", { h: st.id }));
  }

  function traps(st) {
    function write(k, v) {
      if (typeof k !== "string") throw new TypeError("design object fields are named with strings");
      load(st, call("set", { h: st.id, k: k, v: enc(v, 0) }));
      return true;
    }
    return {
      get: function (t, k) { if (typeof k === "string") fresh(st); return t[k]; },
      set: function (t, k, v) { return write(k, v); },
      defineProperty: function (t, k, desc) {
        if (!desc || !("value" in desc)) throw new TypeError("design object fields are plain values");
        return write(k, desc.value);
      },
      deleteProperty: function (t, k) {
        if (typeof k === "string") load(st, call("del", { h: st.id, k: k }));
        return true;
      },
      has: function (t, k) { if (typeof k === "string") fresh(st); return k in t; },
      ownKeys: function (t) { fresh(st); return ownKeys(t); },
      getOwnPropertyDescriptor: function (t, k) { if (typeof k === "string") fresh(st); return getOwnDesc(t, k); },
      setPrototypeOf: function () { throw new TypeError("can't change the prototype of a design object"); },
      preventExtensions: function () { return false; }
    };
  }

  // ---- k.objs
  var MUTATE = { push: 1, pop: 1, shift: 1, unshift: 1, splice: 1, reverse: 1, sort: 1, fill: 1, copyWithin: 1 };
  function snapshot(kid) { return call("objs", { k: kid }).map(dec); }
  function writeBack(kid, arr) {
    var a = [];
    for (var i = 0; i < arr.length; i++) a.push(enc(arr[i], 0));
    call("setObjs", { k: kid, a: a });
  }
  function isIndex(k) { return typeof k === "string" && /^(0|[1-9]\d*)$/.test(k); }

  function objsList(kid) {
    var p = lists.get(kid);
    if (p) return p;
    p = new P([], {
      get: function (t, k) {
        if (k === "length") return call("len", { k: kid });
        if (isIndex(k)) return dec(call("at", { k: kid, i: +k }));
        var arr = snapshot(kid), v = arr[k];
        if (typeof v !== "function") return v;
        if (typeof k === "string" && MUTATE[k] === 1) {
          return function () {
            var a = snapshot(kid), r = a[k].apply(a, arguments);
            writeBack(kid, a);
            return r;
          };
        }
        return function () { var a = snapshot(kid); return a[k].apply(a, arguments); };
      },
      set: function (t, k, v) { var a = snapshot(kid); a[k] = v; writeBack(kid, a); return true; },
      deleteProperty: function (t, k) { var a = snapshot(kid); delete a[k]; writeBack(kid, a); return true; },
      has: function (t, k) { return k in snapshot(kid); },
      ownKeys: function () { return ownKeys(snapshot(kid)); },
      getOwnPropertyDescriptor: function (t, k) { return getOwnDesc(snapshot(kid), k); },
      defineProperty: function () { throw new TypeError("change k.objs with push/splice"); }
    });
    lists.set(kid, p);
    listIdOf.set(p, kid);
    return p;
  }

  // ---- kit facades
  function kitFacade(w) {
    var f = kits.get(w.id);
    if (f) return f;
    f = {};
    var props = dec(w.p), ks = keys(props), i;
    for (i = 0; i < ks.length; i++) define(f, ks[i], { value: deepFreeze(props[ks[i]]), enumerable: true });
    var pure = {};
    for (i = 0; i < w.pure.length; i++) pure[w.pure[i]] = 1;
    w.m.forEach(function (name) {
      define(f, name, {
        value: function () {
          var a = [];
          for (var j = 0; j < arguments.length; j++) a.push(enc(arguments[j], 0));
          var p = { k: w.id, m: name, a: a };
          if (pure[name] !== 1) {
            epoch++;
            // the program line of this call (for the "what your code drew" readout)
            var st = new Error().stack, lm = st && /program\.js:(\d+)/.exec(st);
            if (lm) p.l = +lm[1];
          }
          return dec(call("call", p));
        }
      });
    });
    define(f, "objs", { get: function () { return objsList(w.id); } });
    freeze(f);
    kits.set(w.id, f);
    kitIdOf.set(f, w.id);
    return f;
  }

  // ---- globals
  var init = call("init", {});
  init.fns.forEach(function (name) {
    define(G, name, {
      value: function () {
        var a = [];
        for (var j = 0; j < arguments.length; j++) a.push(enc(arguments[j], 0));
        return dec(call("fn", { f: name, a: a }));
      },
      writable: true, configurable: true
    });
  });
  init.data.forEach(function (name) {
    var cache;
    define(G, name, {
      get: function () {
        if (cache === undefined) cache = deepFreeze(dec(call("data", { n: name })));
        return cache;
      },
      set: function (v) { define(G, name, { value: v, writable: true, configurable: true }); },
      configurable: true
    });
  });
  // deterministic Math.random (mulberry32): a re-run draws the same design
  var seed = 0x2f6b8a1d;
  Math.random = function () {
    seed = (seed + 0x6d2b79f5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  delete G.__vlHost;

  return {
    run: function (build, w, h) {
      return stringify(enc(build(w, h), 0));
    }
  };
})(globalThis.__vlHost)`;
