// Built from gas/ by "npm run build:gas". Edit the source, not this file.
"use strict";
var GeoGang = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // gas/main.ts
  var main_exports = {};
  __export(main_exports, {
    doGet: () => doGet,
    doPost: () => doPost,
    setup: () => setup
  });

  // shared/constants.ts
  var FOREVER = 253402300799e3;

  // server/groups.ts
  var HOUR = 36e5;
  var CODE_LIFETIME = 24 * HOUR;
  var POSITION_LIFETIME = 24 * HOUR;
  var MAX_MEMBERS = 50;
  var MAX_GROUPS_PER_USER = 20;
  var CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  var AppError = class extends Error {
    constructor(status, message) {
      super(message);
      __publicField(this, "status", status);
    }
  };
  var SOON = 500;
  var LOCATIONS_EVERY = 3e4;
  var Groups = class {
    constructor(data, crypto, events, now = Date.now) {
      __publicField(this, "crypto", crypto);
      __publicField(this, "events", events);
      __publicField(this, "now", now);
      __publicField(this, "users", /* @__PURE__ */ new Map());
      __publicField(this, "groups", /* @__PURE__ */ new Map());
      __publicField(this, "members", /* @__PURE__ */ new Map());
      __publicField(this, "positions", /* @__PURE__ */ new Map());
      var _a, _b, _c;
      for (const user of data.Users) this.users.set(user.userId, user);
      for (const group of data.Groups) {
        this.groups.set(group.groupId, group);
        this.members.set(group.groupId, /* @__PURE__ */ new Map());
        this.positions.set(group.groupId, /* @__PURE__ */ new Map());
      }
      for (const m of data.Members) {
        if (this.users.has(m.userId)) (_a = this.members.get(m.groupId)) == null ? void 0 : _a.set(m.userId, m);
      }
      for (const { groupId, userId, ...position } of data.LastLocations) {
        if ((_b = this.members.get(groupId)) == null ? void 0 : _b.has(userId)) (_c = this.positions.get(groupId)) == null ? void 0 : _c.set(userId, position);
      }
    }
    rows(tab) {
      switch (tab) {
        case "Users":
          return [...this.users.values()];
        case "Groups":
          return [...this.groups.values()];
        case "Members":
          return [...this.members.values()].flatMap((m) => [...m.values()]);
        case "LastLocations":
          return [...this.positions].flatMap(([groupId, byUser]) => [...byUser].map(([userId, position]) => ({ groupId, userId, ...position })));
      }
    }
    signIn(profile) {
      var _a;
      const known = this.users.get(profile.id);
      if (known && known.name === profile.name && known.email === profile.email && known.photoUrl === profile.photoUrl) return;
      const { id, ...rest } = profile;
      this.users.set(id, { userId: id, ...rest, createdAt: (_a = known == null ? void 0 : known.createdAt) != null ? _a : this.now() });
      this.events.dirty("Users", SOON);
    }
    me(userId) {
      const user = this.users.get(userId);
      return user ? { id: user.userId, name: user.name, email: user.email, photoUrl: user.photoUrl } : null;
    }
    listFor(userId) {
      return [...this.groups.values()].flatMap((group) => {
        const all = this.members.get(group.groupId);
        const mine = all.get(userId);
        if (!mine) return [];
        const pending = mine.status === "pending";
        return [{
          id: group.groupId,
          name: group.name,
          owner: mine.role === "owner",
          pending,
          members: pending ? 0 : [...all.values()].filter((m) => m.status === "active").length
        }];
      });
    }
    create(userId, name, approvalRequired) {
      this.assertRoomForGroup(userId);
      const groupId = this.crypto.id();
      const group = {
        groupId,
        name,
        ownerId: userId,
        codeHash: "",
        codeExpiresAt: 0,
        approvalRequired,
        createdAt: this.now()
      };
      this.groups.set(groupId, group);
      this.members.set(groupId, /* @__PURE__ */ new Map([[userId, { groupId, userId, role: "owner", status: "active", shareUntil: 0 }]]));
      this.positions.set(groupId, /* @__PURE__ */ new Map());
      this.events.dirty("Members", SOON);
      return this.newCode(userId, groupId);
    }
    /** Only a keyed hash is stored, so a new code replaces the old one. */
    newCode(userId, groupId) {
      const group = this.ownedGroup(userId, groupId);
      let raw;
      do
        raw = this.crypto.code();
      while (this.findByCode(raw));
      group.codeHash = this.crypto.hash(raw);
      group.codeExpiresAt = this.now() + CODE_LIFETIME;
      this.events.dirty("Groups", SOON);
      return { groupId, code: `${raw.slice(0, 3)}-${raw.slice(3)}`, expiresAt: group.codeExpiresAt };
    }
    join(userId, code) {
      const group = this.findByCode(code.toUpperCase().replace(/[^0-9A-Z]/g, ""));
      if (!group) throw new AppError(404, "That code is wrong or has expired. Ask for a new one.");
      const all = this.members.get(group.groupId);
      if (!all.has(userId)) {
        this.assertRoomForGroup(userId);
        if (all.size >= MAX_MEMBERS) throw new AppError(409, `This group is full (${MAX_MEMBERS} people).`);
        all.set(userId, {
          groupId: group.groupId,
          userId,
          role: "member",
          status: group.approvalRequired ? "pending" : "active",
          shareUntil: 0
        });
        this.events.dirty("Members", SOON);
        this.events.groupChanged(group.groupId);
      }
      return { groupId: group.groupId };
    }
    approve(ownerId, groupId, userId) {
      this.ownedGroup(ownerId, groupId);
      const member = this.members.get(groupId).get(userId);
      if (!member) throw new AppError(404, "That person is no longer waiting.");
      member.status = "active";
      this.events.dirty("Members", SOON);
      this.events.groupChanged(groupId);
    }
    /** The owner can remove anyone; anyone can leave. When the owner leaves, the group is deleted. */
    remove(actorId, groupId, userId) {
      const all = this.members.get(groupId);
      const actor = all == null ? void 0 : all.get(actorId);
      if (!all || !actor) throw new AppError(404, "Group not found.");
      if (actorId !== userId && actor.role !== "owner") throw new AppError(403, "Only the group owner can do that.");
      const target = all.get(userId);
      if (!target) return;
      const removed = target.role === "owner" ? [...all.keys()] : [userId];
      if (target.role === "owner") {
        this.groups.delete(groupId);
        this.members.delete(groupId);
        this.positions.delete(groupId);
        this.events.dirty("Groups", 0);
      } else {
        all.delete(userId);
        this.positions.get(groupId).delete(userId);
      }
      this.events.dirty("Members", 0);
      this.events.dirty("LastLocations", 0);
      for (const id of removed) this.events.memberRemoved(groupId, id);
      if (this.groups.has(groupId)) this.events.groupChanged(groupId);
    }
    startSharing(userId, groupId, hours) {
      this.activeMember(userId, groupId).shareUntil = hours === null ? FOREVER : this.now() + hours * HOUR;
      this.events.dirty("Members", SOON);
      this.events.groupChanged(groupId);
    }
    stopSharing(userId, groupId) {
      this.endSharing(this.activeMember(userId, groupId));
      this.events.groupChanged(groupId);
    }
    /** Returns false when the sender isn't sharing, so the position is dropped. */
    updatePosition(userId, groupId, at) {
      var _a;
      const member = (_a = this.members.get(groupId)) == null ? void 0 : _a.get(userId);
      if (!member || member.status !== "active" || member.shareUntil <= this.now()) return false;
      const position = { lat: at.lat, lng: at.lng, accuracy: Math.round(at.accuracy), updatedAt: this.now() };
      this.positions.get(groupId).set(userId, position);
      this.events.dirty("LastLocations", LOCATIONS_EVERY);
      this.events.positionChanged(groupId, userId, position);
      return true;
    }
    /** Ends expired shares and deletes positions older than a day. */
    sweep() {
      const now = this.now();
      for (const [groupId, all] of this.members) {
        let changed = false;
        for (const member of all.values()) {
          if (member.shareUntil > 0 && member.shareUntil <= now) {
            this.endSharing(member);
            changed = true;
          }
        }
        const positions = this.positions.get(groupId);
        for (const [userId, position] of positions) {
          if (now - position.updatedAt > POSITION_LIFETIME) {
            positions.delete(userId);
            this.events.dirty("LastLocations", 0);
            changed = true;
          }
        }
        if (changed) this.events.groupChanged(groupId);
      }
    }
    membership(userId, groupId) {
      var _a;
      const member = (_a = this.members.get(groupId)) == null ? void 0 : _a.get(userId);
      return member ? { status: member.status, groupName: this.groups.get(groupId).name } : null;
    }
    stateFor(userId, groupId) {
      const you = this.activeMember(userId, groupId);
      const group = this.groups.get(groupId);
      const now = this.now();
      const all = [...this.members.get(groupId).values()];
      const owner = you.role === "owner";
      return {
        id: groupId,
        name: group.name,
        owner,
        youId: userId,
        shareUntil: you.shareUntil > now ? you.shareUntil : 0,
        members: all.filter((m) => m.status === "active").map((m) => {
          var _a;
          const user = this.users.get(m.userId);
          const sharing = m.shareUntil > now;
          return {
            id: m.userId,
            name: user.name,
            photoUrl: user.photoUrl,
            owner: m.role === "owner",
            sharing,
            position: sharing ? (_a = this.positions.get(groupId).get(m.userId)) != null ? _a : null : null
          };
        }),
        pending: owner ? all.filter((m) => m.status === "pending").map((m) => {
          const user = this.users.get(m.userId);
          return { id: m.userId, name: user.name, email: user.email };
        }) : []
      };
    }
    endSharing(member) {
      member.shareUntil = 0;
      this.positions.get(member.groupId).delete(member.userId);
      this.events.dirty("Members", 0);
      this.events.dirty("LastLocations", 0);
    }
    activeMember(userId, groupId) {
      var _a;
      const member = (_a = this.members.get(groupId)) == null ? void 0 : _a.get(userId);
      if (!member) throw new AppError(404, "Group not found.");
      if (member.status !== "active") throw new AppError(403, "The group owner has not approved you yet.");
      return member;
    }
    ownedGroup(userId, groupId) {
      if (this.activeMember(userId, groupId).role !== "owner") throw new AppError(403, "Only the group owner can do that.");
      return this.groups.get(groupId);
    }
    assertRoomForGroup(userId) {
      if (this.listFor(userId).length >= MAX_GROUPS_PER_USER) {
        throw new AppError(409, `You can be in ${MAX_GROUPS_PER_USER} groups. Leave one first.`);
      }
    }
    findByCode(raw) {
      const hash = this.crypto.hash(raw);
      return [...this.groups.values()].find((g) => g.codeHash === hash && g.codeExpiresAt > this.now());
    }
  };

  // gas/auth.ts
  var WEEK_MS = 7 * 24 * 36e5;
  function secret() {
    const store = PropertiesService.getScriptProperties();
    const saved = store.getProperty("SECRET");
    if (saved) return saved;
    const lock = LockService.getScriptLock();
    lock.waitLock(2e4);
    try {
      const raced = store.getProperty("SECRET");
      if (raced) return raced;
      const fresh = Utilities.getUuid() + Utilities.getUuid();
      store.setProperty("SECRET", fresh);
      return fresh;
    } finally {
      lock.releaseLock();
    }
  }
  var encode = (bytes) => Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, "");
  var sign = (purpose, text2) => Utilities.computeHmacSha256Signature(`${purpose}:${text2}`, secret());
  var scriptCrypto = {
    id: () => Utilities.getUuid(),
    code: () => {
      let code = "";
      while (code.length < 6) {
        for (const signed of sign("code", Utilities.getUuid() + Utilities.getUuid())) {
          const byte = signed & 255;
          if (byte < 248 && code.length < 6) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
        }
      }
      return code;
    },
    hash: (raw) => encode(sign("invite", raw))
  };
  function verifyGoogle(credential) {
    var _a;
    const response = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo", {
      method: "post",
      payload: { id_token: credential },
      muteHttpExceptions: true
    });
    const claims = response.getResponseCode() === 200 ? JSON.parse(response.getContentText()) : {};
    const issuer = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
    if (claims.aud !== "674713422029-bs0vmhl3gtv25uj26n2dpd6tc67hbhck.apps.googleusercontent.com" || !issuer || !claims.sub || !claims.email || String(claims.email_verified) !== "true" || Number(claims.exp) * 1e3 <= Date.now()) {
      throw new AppError(401, "Google sign-in failed. Try again.");
    }
    return { id: `g:${claims.sub}`, name: (claims.name || claims.email).trim(), email: claims.email, photoUrl: (_a = claims.picture) != null ? _a : "" };
  }
  function newSession(userId) {
    const body = `${userId}|${Date.now() + WEEK_MS}`;
    return `${body}|${encode(sign("session", body))}`;
  }
  function readSession(token) {
    if (typeof token === "string" && token.length < 300) {
      const cut = token.lastIndexOf("|");
      const body = token.slice(0, cut);
      const given = token.slice(cut + 1);
      const expected = encode(sign("session", body));
      let different = given.length ^ expected.length;
      for (let i = 0; i < expected.length; i++) different |= expected.charCodeAt(i) ^ given.charCodeAt(i % (given.length || 1));
      if (cut > 0 && different === 0 && Number(body.slice(body.lastIndexOf("|") + 1)) > Date.now()) return body.slice(0, body.lastIndexOf("|"));
    }
    throw new AppError(401, "Sign in to continue.");
  }

  // gas/storage.ts
  var COLUMNS = {
    Users: { userId: "text", name: "text", email: "text", photoUrl: "text", createdAt: "number" },
    Groups: {
      groupId: "text",
      name: "text",
      ownerId: "text",
      codeHash: "text",
      codeExpiresAt: "number",
      approvalRequired: "flag",
      createdAt: "number"
    },
    Members: { groupId: "text", userId: "text", role: "text", status: "text", shareUntil: "number" }
  };
  var TABS = Object.keys(COLUMNS);
  var DATA_KEY = "sheet-data";
  var DATA_SECONDS = 300;
  var MAX_CACHE_CHARS = 9e4;
  var MAX_CACHE_SECONDS = 21600;
  var toCell = (value) => typeof value === "string" && /^[=+\-@']/.test(value) ? ` ${value}` : value;
  function sheetFor(tab) {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    const existing = book.getSheetByName(tab);
    if (existing) return existing;
    const names = Object.keys(COLUMNS[tab]);
    const sheet = book.insertSheet(tab);
    sheet.getRange(1, 1, 1, names.length).setValues([names]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  function readTab(tab) {
    const kinds = COLUMNS[tab];
    const names = Object.keys(kinds);
    const sheet = sheetFor(tab);
    const values = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), names.length).getValues();
    if (names.some((name, c) => values[0][c] !== name)) throw new Error(`"${tab}" row 1 must be: ${names.join(", ")}`);
    return values.slice(1).flatMap((cells, r) => {
      if (cells.every((cell) => cell === "")) return [];
      return [Object.fromEntries(names.map((name, c) => {
        const cell = cells[c];
        const kind = kinds[name];
        if (kind === "text") return [name, String(cell).trimStart()];
        if (typeof cell !== (kind === "number" ? "number" : "boolean")) throw new Error(`"${tab}" row ${r + 2}, column ${name}: expected a ${kind}`);
        return [name, cell];
      }))];
    });
  }
  function writeTab(tab, rows) {
    const kinds = COLUMNS[tab];
    const names = Object.keys(kinds);
    const sheet = sheetFor(tab);
    const before = sheet.getLastRow() - 1;
    if (rows.length) {
      const short = rows.length + 1 - sheet.getMaxRows();
      if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short + 200);
      const range = sheet.getRange(2, 1, rows.length, names.length);
      range.setNumberFormats(rows.map(() => names.map((name) => kinds[name] === "text" ? "@" : "0")));
      range.setValues(rows.map((row) => names.map((name) => toCell(row[name]))));
    }
    if (before > rows.length) sheet.getRange(2 + rows.length, 1, before - rows.length, names.length).clearContent();
  }
  var cache = () => CacheService.getScriptCache();
  function remember(data) {
    const json = JSON.stringify(data);
    if (json.length <= MAX_CACHE_CHARS) cache().put(DATA_KEY, json, DATA_SECONDS);
    else cache().remove(DATA_KEY);
  }
  function withLock(work) {
    const lock = LockService.getScriptLock();
    lock.waitLock(2e4);
    try {
      return work();
    } finally {
      lock.releaseLock();
    }
  }
  function readSheet() {
    return Object.fromEntries(TABS.map((tab) => [tab, readTab(tab)]));
  }
  function saveSheet(changes, all) {
    cache().remove(DATA_KEY);
    for (const tab of TABS) if (changes[tab]) writeTab(tab, changes[tab]);
    SpreadsheetApp.flush();
    remember(all);
  }
  function readCached() {
    const hit = cache().get(DATA_KEY);
    if (hit) return JSON.parse(hit);
    return withLock(() => {
      const data = readSheet();
      remember(data);
      return data;
    });
  }
  var positionKey = (groupId, userId) => `at:${groupId}:${userId}`;
  function readPositions(groupId, userIds) {
    if (!userIds.length) return [];
    const found = cache().getAll(userIds.map((id) => positionKey(groupId, id)));
    return userIds.flatMap((userId) => {
      const json = found[positionKey(groupId, userId)];
      return json ? [{ groupId, userId, ...JSON.parse(json) }] : [];
    });
  }
  function writePosition(groupId, userId, position, shareUntil) {
    const seconds = Math.min(MAX_CACHE_SECONDS, Math.ceil((shareUntil - position.updatedAt) / 1e3));
    if (seconds > 0) cache().put(positionKey(groupId, userId), JSON.stringify(position), seconds);
  }
  function forgetPositions(groupId, userIds) {
    if (userIds.length) cache().removeAll(userIds.map((id) => positionKey(groupId, id)));
  }
  function underLimit(what, userId, max) {
    var _a;
    const key = `limit:${what}:${userId}:${Math.floor(Date.now() / 6e4)}`;
    const count = Number((_a = cache().get(key)) != null ? _a : 0) + 1;
    cache().put(key, String(count), 120);
    return count <= max;
  }

  // gas/main.ts
  var quiet = { dirty() {
  }, groupChanged() {
  }, positionChanged() {
  }, memberRemoved() {
  } };
  function text(body, key, max, problem) {
    const value = body[key];
    if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new AppError(400, problem);
    return value.trim();
  }
  var groupIdIn = (body) => text(body, "groupId", 36, "Group not found.");
  var userIdIn = (body) => text(body, "userId", 100, "Person not found.");
  function positionIn(value) {
    const { lat, lng, accuracy } = value != null ? value : {};
    const within = (n, min, max) => typeof n === "number" && n >= min && n <= max;
    if (!within(lat, -90, 90) || !within(lng, -180, 180) || !within(accuracy, 0, 1e5)) throw new AppError(400, "That position is not valid.");
    return { lat, lng, accuracy };
  }
  function change(work) {
    return withLock(() => {
      const dirty = /* @__PURE__ */ new Set();
      const groups = new Groups({ ...readSheet(), LastLocations: [] }, scriptCrypto, { ...quiet, dirty: (tab) => dirty.add(tab) });
      const result = work(groups);
      const all = { Users: groups.rows("Users"), Groups: groups.rows("Groups"), Members: groups.rows("Members") };
      const changes = Object.fromEntries(Object.keys(all).filter((t) => dirty.has(t)).map((t) => [t, all[t]]));
      if (Object.keys(changes).length) saveSheet(changes, all);
      return result;
    });
  }
  var peopleIn = (data, groupId) => data.Members.filter((m) => m.groupId === groupId).map((m) => m.userId);
  function sync(userId, body) {
    const groupId = groupIdIn(body);
    const data = readCached();
    const groups = new Groups({ ...data, LastLocations: readPositions(groupId, peopleIn(data, groupId)) }, scriptCrypto, {
      ...quiet,
      positionChanged: (id, who, position) => {
        writePosition(id, who, position, data.Members.find((m) => m.groupId === id && m.userId === who).shareUntil);
      }
    });
    const membership = groups.membership(userId, groupId);
    if (!membership) return { type: "removed" };
    if (membership.status === "pending") return { type: "pending", groupName: membership.groupName };
    if (body.position) groups.updatePosition(userId, groupId, positionIn(body.position));
    return { type: "state", now: Date.now(), group: groups.stateFor(userId, groupId) };
  }
  function handle(body) {
    if (body.action === "signIn") {
      const me = verifyGoogle(text(body, "credential", 8192, "Google sign-in failed. Try again."));
      change((groups) => groups.signIn(me));
      return { me, token: newSession(me.id) };
    }
    const userId = readSession(body.token);
    const limit = (max) => {
      if (!underLimit(String(body.action), userId, max)) throw new AppError(429, "Too many tries. Wait a minute and try again.");
    };
    const viewer = () => {
      const groups = new Groups({ ...readCached(), LastLocations: [] }, scriptCrypto, quiet);
      const me = groups.me(userId);
      if (!me) throw new AppError(401, "Sign in to continue.");
      return { groups, me };
    };
    switch (body.action) {
      case "sync":
        return sync(userId, body);
      case "me":
        return viewer().me;
      case "groups":
        return viewer().groups.listFor(userId);
      case "create": {
        limit(10);
        viewer();
        const name = text(body, "name", 40, "Enter a group name of 40 characters or fewer.");
        return change((groups) => groups.create(userId, name, body.approvalRequired !== false));
      }
      case "join": {
        limit(10);
        viewer();
        const code = text(body, "code", 20, "Enter a group code.");
        return change((groups) => groups.join(userId, code));
      }
      case "newCode":
        limit(10);
        return change((groups) => groups.newCode(userId, groupIdIn(body)));
      case "approve":
        return change((groups) => groups.approve(userId, groupIdIn(body), userIdIn(body)));
      case "remove": {
        const groupId = groupIdIn(body);
        const gone = userIdIn(body);
        const before = peopleIn(readCached(), groupId);
        change((groups) => groups.remove(userId, groupId, gone));
        const after = new Set(peopleIn(readCached(), groupId));
        return forgetPositions(groupId, [.../* @__PURE__ */ new Set([...before, gone])].filter((id) => !after.has(id)));
      }
      case "share": {
        const { hours } = body;
        if (hours !== 1 && hours !== 8 && hours !== null) throw new AppError(400, "Choose how long to share.");
        const groupId = groupIdIn(body);
        forgetPositions(groupId, [userId]);
        return change((groups) => groups.startSharing(userId, groupId, hours));
      }
      case "stop": {
        const groupId = groupIdIn(body);
        change((groups) => groups.stopSharing(userId, groupId));
        return forgetPositions(groupId, [userId]);
      }
      default:
        throw new AppError(404, "Unknown request.");
    }
  }
  function doPost(event) {
    var _a;
    let reply;
    try {
      reply = { ok: true, data: (_a = handle(JSON.parse(event.postData.contents))) != null ? _a : null };
    } catch (error) {
      if (error instanceof AppError) reply = { ok: false, status: error.status, error: error.message };
      else {
        console.error(error instanceof Error ? error.stack : error);
        reply = { ok: false, status: 500, error: "Something went wrong. Try again." };
      }
    }
    return ContentService.createTextOutput(JSON.stringify(reply)).setMimeType(ContentService.MimeType.JSON);
  }
  function doGet() {
    return ContentService.createTextOutput("GeoGang is running.");
  }
  function setup() {
    withLock(() => readSheet());
    scriptCrypto.hash("ready");
    console.log("GeoGang is ready. Now deploy it as a web app.");
  }
  return __toCommonJS(main_exports);
})();
function doPost(e) { return GeoGang.doPost(e); }
function doGet() { return GeoGang.doGet(); }
function setup() { GeoGang.setup(); }
