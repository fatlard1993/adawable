# The family passcode

> server/passcode.js

Six digits are few enough for a machine to try them all in seconds, so the passcode is only as good as what slows the guessing. Every way of trying one is held to the same count, and nothing a device is given lets it try them somewhere else.

This is a lock for a home network. The studio's own computer is trusted without it, which is why the studio [can't sit behind a proxy or tunnel on the same machine](../docs/network.md): everything through one would arrive as that computer.

## Who is asked

- this computer never is, by its own address or by loopback; any other device is, and hears nothing but the lock until it answers
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then Subject.passcodeGate({ passcode: "424242", secret: "s", ownAddresses: () => ["192.168.1.20"] }) captures gate then await gate.route(on.ask("/api/songs"), on.from("127.0.0.1")) captures loopback then await gate.route(on.ask("/api/songs"), on.from("::ffff:192.168.1.20")) captures own then await gate.route(on.ask("/api/songs"), on.from("192.168.1.50")) captures phone then await gate.route(on.ask("/api/passcode"), on.from("192.168.1.50")) captures asking -> loopback === undefined && own === undefined && phone.status === 401 && asking.status === 401
- the page itself loads for anyone, so it can ask
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then Subject.passcodeGate({ passcode: "424242", secret: "s" }) captures gate then await gate.route(on.ask("/"), on.from("192.168.1.50")) captures page -> page === undefined
- a device that gives it is remembered
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.serverAnswers() then Subject.passcodeGate({ passcode: "424242", secret: "s" }) captures gate then await gate.route(on.ask("/api/unlock", { passcode: "424242" }), on.from("192.168.1.50")) captures given then given.headers.get("set-cookie") captures cookie then await gate.route(on.ask("/api/songs", { cookie }), on.from("192.168.1.50")) captures after -> given.status === 200 && after === undefined

## A cookie says nothing about the passcode

- it is signed with a secret made on the first run, so one that leaks can't be tried against all the passcodes there are // a plain hash of six digits falls in seconds, and a salt kept beside it in the cookie would still leave six digits to try
  - new Array() captures start then Subject.cookieFor("424242", "one studio") captures here then Subject.cookieFor("424242", "another") captures there -> here !== there && !here.includes("424242") && here === Subject.cookieFor("424242", "one studio")
- the secret is made once, and only this computer's user can read it
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.studio() captures home then process.umask(0) captures umask then Subject.loadSecret(home.folder) captures made then process.umask(umask) then require("node:fs").statSync(home.folder + "/cookie-secret").mode captures mode -> made.length === 64 && Subject.loadSecret(home.folder) === made && (mode & 0o077) === 0
- one given over the secure port is never sent over the plain one
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.serverAnswers() then Subject.passcodeGate({ passcode: "424242", secret: "s" }) captures gate then await gate.route(on.ask("/api/unlock", { passcode: "424242", secure: true }), on.from("192.168.1.50")) captures secure then await gate.route(on.ask("/api/unlock", { passcode: "424242" }), on.from("192.168.1.50")) captures plain -> secure.headers.get("set-cookie").includes("; Secure") && !plain.headers.get("set-cookie").includes("; Secure")

## Guessing is slowed, whichever way it's done

- after eight tries in a minute an address waits, and even the right passcode does
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then ({ now: 1000 }) captures clock then Subject.passcodeGate({ passcode: "424242", secret: "s", now: () => clock.now }) captures gate then (async passcode => (await gate.route(on.ask("/api/unlock", { passcode }), on.from("10.0.0.9"))).status) captures guess then [await guess("1"), await guess("2"), await guess("3"), await guess("4"), await guess("5"), await guess("6"), await guess("7"), await guess("8")].join() captures tries then await guess("424242") captures ninth then (clock.now += 61000) then await guess("424242") captures later -> tries === "403,403,403,403,403,403,403,403" && ninth === 429 && later === 200
- a cookie that doesn't match is a guess like any other, on the same count // otherwise the cookie is a second door with nobody counting
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then Subject.passcodeGate({ passcode: "424242", secret: "s", now: () => 1000 }) captures gate then (async code => (await gate.route(on.ask("/api/songs", { cookie: Subject.cookieFor(code, "s") }), on.from("10.0.0.9"))).status) captures guess then [await guess("1"), await guess("2"), await guess("3"), await guess("4"), await guess("5"), await guess("6"), await guess("7"), await guess("8")].join() captures tries then await guess("9") captures ninth then await gate.route(on.ask("/api/unlock", { passcode: "424242" }), on.from("10.0.0.9")) captures form -> tries === "401,401,401,401,401,401,401,401" && ninth === 429 && form.status === 429
- it is also cleared in the same answer, so a device holding an old one spends one try on it, not all eight
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then await on.serverAnswers() then Subject.passcodeGate({ passcode: "424242", secret: "s" }) captures gate then await gate.route(on.ask("/api/unlock", { cookie: Subject.cookieFor("111111", "s") }), on.from("192.168.1.50")) captures answer then await answer.json() captures body -> body.locked === true && answer.headers.get("set-cookie").includes("Max-Age=0")
- a device already let in isn't shut out by someone guessing from its address
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then Subject.passcodeGate({ passcode: "424242", secret: "s", now: () => 1000 }) captures gate then await Promise.all(Array.from({ length: 12 }, () => gate.route(on.ask("/api/unlock", { passcode: "0" }), on.from("10.0.0.9")))) then await gate.route(on.ask("/api/songs", { cookie: Subject.cookieFor("424242", "s") }), on.from("10.0.0.9")) captures known -> known === undefined
- a passcode far too long to be one is turned away unread // the server takes uploads of gigabytes, and this route answers before any passcode
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then Subject.passcodeGate({ passcode: "424242", secret: "s" }) captures gate then ({ read: false }) captures body then Object.assign(on.ask("/api/unlock", { passcode: "0", length: 5000000 }), { json: async () => ((body.read = true), {}) }) captures flood then await gate.route(flood, on.from("10.0.0.7")) captures declared then new Request("http://me/api/unlock", { method: "POST", body: "9".repeat(5000) }) captures quiet then await gate.route(quiet, on.from("10.0.0.7")) captures undeclared -> declared.status === 413 && body.read === false && undeclared.status === 413

## One address for every device

What a browser keeps for a site, arcade mode and the field recorder's waiting sounds, it keeps by address. A studio reached by two names would lose them between one and the other.

- a device's page moves to the secure address on the network the device is on, keeping where it was going
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then Subject.oneAddress({ port: 8036, securePort: 8037, ownAddresses: () => ["172.17.0.1", "192.168.1.20"] }) captures move then move(new Request("http://studio.local:8036/?x=1"), on.from("192.168.1.50")) captures moved -> moved.status === 302 && moved.headers.get("location") === "https://192.168.1.20:8037/?x=1"
- the right address, the API, this computer, and a device on no network of ours are left where they are
  - new Array() captures start then await import(process.cwd() + "/lld/standIns.js") captures on then Subject.oneAddress({ port: 8036, securePort: 8037, ownAddresses: () => ["192.168.1.20"] }) captures move then move(new Request("https://192.168.1.20:8037/"), on.from("192.168.1.50")) captures there then move(new Request("http://studio.local:8036/api/songs"), on.from("192.168.1.50")) captures api then move(new Request("http://192.168.1.20:8036/"), on.from("192.168.1.20")) captures here then move(new Request("http://studio.local:8036/"), on.from("10.9.9.9")) captures away -> there === undefined && api === undefined && here === undefined && away === undefined
