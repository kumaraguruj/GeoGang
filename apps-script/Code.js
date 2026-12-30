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
  var __toCommonJS = (mod2) => __copyProps(__defProp({}, "__esModule", { value: true }), mod2);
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
  var STOP_RADII = [50, 100, 250, 500];
  var MAX_STOPS = 20;
  var ARRIVAL_LIFETIME_MS = 6 * 36e5;
  var SOS_LIFETIME_MS = 12 * 36e5;
  var SOS_SHARE_MS = 8 * 36e5;

  // shared/geo.ts
  var EARTH_METERS = 6371e3;
  var RAD = Math.PI / 180;
  function metersToPath(target, from, to) {
    const wrap = (degrees) => (degrees + 540) % 360 - 180;
    const flat = (p) => ({
      x: wrap(p.lng - target.lng) * RAD * EARTH_METERS * Math.cos(target.lat * RAD),
      y: (p.lat - target.lat) * RAD * EARTH_METERS
    });
    const a = flat(from);
    const b = flat(to);
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length = dx * dx + dy * dy;
    const along = length ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / length)) : 0;
    return Math.hypot(a.x + along * dx, a.y + along * dy);
  }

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
  var PATH_GAP = 6e4;
  var SOON = 500;
  var LOCATIONS_EVERY = 3e4;
  var Groups = class {
    constructor(data, crypto, events, now = Date.now, live = {}) {
      __publicField(this, "crypto", crypto);
      __publicField(this, "events", events);
      __publicField(this, "now", now);
      __publicField(this, "users", /* @__PURE__ */ new Map());
      __publicField(this, "groups", /* @__PURE__ */ new Map());
      __publicField(this, "members", /* @__PURE__ */ new Map());
      __publicField(this, "positions", /* @__PURE__ */ new Map());
      __publicField(this, "stops", /* @__PURE__ */ new Map());
      /** Group, then person, to when they sent an SOS that is still on. */
      __publicField(this, "sos", /* @__PURE__ */ new Map());
      /** Group, then person. Kept in memory only, because it says where people have been. */
      __publicField(this, "arrivals", /* @__PURE__ */ new Map());
      /** Group, then the person who answered. In memory only: it matters while the SOS is on. */
      __publicField(this, "replies", /* @__PURE__ */ new Map());
      __publicField(this, "trips", /* @__PURE__ */ new Map());
      for (const user of data.Users) this.users.set(user.userId, user);
      for (const group of data.Groups) {
        this.groups.set(group.groupId, group);
        this.members.set(group.groupId, /* @__PURE__ */ new Map());
        this.positions.set(group.groupId, /* @__PURE__ */ new Map());
        this.stops.set(group.groupId, /* @__PURE__ */ new Map());
        this.arrivals.set(group.groupId, /* @__PURE__ */ new Map());
        this.sos.set(group.groupId, /* @__PURE__ */ new Map());
        this.replies.set(group.groupId, /* @__PURE__ */ new Map());
        this.trips.set(group.groupId, /* @__PURE__ */ new Map());
      }
      for (const stop of data.Stops) this.stops.get(stop.groupId)?.set(stop.stopId, stop);
      for (const m of data.Members) {
        if (this.users.has(m.userId)) this.members.get(m.groupId)?.set(m.userId, m);
      }
      for (const { groupId, userId, ...position } of data.LastLocations) {
        if (this.members.get(groupId)?.has(userId)) this.positions.get(groupId)?.set(userId, position);
      }
      for (const { groupId, userId, startedAt } of data.SOS) {
        if (this.members.get(groupId)?.has(userId)) this.sos.get(groupId)?.set(userId, startedAt);
      }
      for (const { groupId, userId, reached } of live.arrivals ?? []) this.arrivals.get(groupId)?.set(userId, reached);
      for (const { groupId, userId, replies: given } of live.replies ?? []) this.replies.get(groupId)?.set(userId, given);
      for (const { groupId, userId, trip } of live.trips ?? []) this.trips.get(groupId)?.set(userId, trip);
    }
    rows(tab) {
      switch (tab) {
        case "Users":
          return [...this.users.values()];
        case "Groups":
          return [...this.groups.values()];
        case "Members":
          return [...this.members.values()].flatMap((m) => [...m.values()]);
        case "Stops":
          return [...this.stops.values()].flatMap((s) => [...s.values()]);
        case "SOS":
          return [...this.sos].flatMap(([groupId, byUser]) => [...byUser].map(([userId, startedAt]) => ({ groupId, userId, startedAt })));
        case "LastLocations":
          return [...this.positions].flatMap(([groupId, byUser]) => [...byUser].map(([userId, { lat, lng, accuracy, updatedAt }]) => ({ groupId, userId, lat, lng, accuracy, updatedAt })));
      }
    }
    signIn(profile) {
      const known = this.users.get(profile.id);
      if (known && known.name === profile.name && known.email === profile.email && known.photoUrl === profile.photoUrl) return;
      const { id, ...rest } = profile;
      this.users.set(id, { userId: id, ...rest, createdAt: known?.createdAt ?? this.now() });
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
      this.stops.set(groupId, /* @__PURE__ */ new Map());
      this.arrivals.set(groupId, /* @__PURE__ */ new Map());
      this.sos.set(groupId, /* @__PURE__ */ new Map());
      this.replies.set(groupId, /* @__PURE__ */ new Map());
      this.trips.set(groupId, /* @__PURE__ */ new Map());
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
      const actor = all?.get(actorId);
      if (!all || !actor) throw new AppError(404, "Group not found.");
      if (actorId !== userId && actor.role !== "owner") throw new AppError(403, "Only the group owner can do that.");
      const target = all.get(userId);
      if (!target) return;
      const removed = target.role === "owner" ? [...all.keys()] : [userId];
      if (target.role === "owner") {
        this.groups.delete(groupId);
        this.members.delete(groupId);
        this.positions.delete(groupId);
        if (this.stops.get(groupId)?.size) this.events.dirty("Stops", 0);
        this.stops.delete(groupId);
        this.arrivals.delete(groupId);
        if (this.sos.get(groupId)?.size) this.events.dirty("SOS", 0);
        this.sos.delete(groupId);
        this.replies.delete(groupId);
        this.trips.delete(groupId);
        this.events.dirty("Groups", 0);
      } else {
        all.delete(userId);
        this.positions.get(groupId).delete(userId);
        this.arrivals.get(groupId).delete(userId);
        this.replies.get(groupId).delete(userId);
        this.trips.get(groupId).delete(userId);
        if (this.sos.get(groupId).delete(userId)) this.events.dirty("SOS", 0);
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
    updatePosition(userId, groupId, at, trip = null) {
      const member = this.members.get(groupId)?.get(userId);
      if (!member || member.status !== "active" || member.shareUntil <= this.now()) return false;
      const previous = this.positions.get(groupId).get(userId);
      const position = { lat: at.lat, lng: at.lng, accuracy: Math.round(at.accuracy), updatedAt: this.now(), ...at.battery === void 0 ? {} : { battery: at.battery } };
      this.positions.get(groupId).set(userId, position);
      this.events.dirty("LastLocations", LOCATIONS_EVERY);
      if (trip) this.trips.get(groupId).set(userId, trip);
      this.events.positionChanged(groupId, userId, position, trip);
      this.checkStops(groupId, userId, previous, position);
      return true;
    }
    /** Alerts the whole group. Returns false for a repeat. Also shares the sender's location, because an SOS without a place is little help. */
    startSos(userId, groupId) {
      const member = this.activeMember(userId, groupId);
      const now = this.now();
      const all = this.sos.get(groupId);
      const isNew = now - (all.get(userId) ?? -Infinity) > SOS_LIFETIME_MS;
      if (isNew) {
        all.set(userId, now);
        this.events.dirty("SOS", 0);
      }
      if (member.shareUntil < now + SOS_SHARE_MS) {
        member.shareUntil = now + SOS_SHARE_MS;
        this.events.dirty("Members", 0);
      }
      this.events.groupChanged(groupId);
      return isNew;
    }
    /** Tells the sender that this person has seen the SOS, or is on the way. Returns true when they have just said they're coming. */
    replySos(userId, groupId, senderId, coming) {
      this.activeMember(userId, groupId);
      const sosAt = this.sosAt(groupId, senderId);
      if (!sosAt || senderId === userId) throw new AppError(409, "This SOS has ended.");
      const given = this.replies.get(groupId).get(userId) ?? {};
      const before = given[senderId]?.sosAt === sosAt ? given[senderId] : null;
      if (before?.coming === coming) return false;
      given[senderId] = { sosAt, coming, at: this.now() };
      this.replies.get(groupId).set(userId, given);
      this.events.repliesChanged(groupId, userId, given);
      return coming;
    }
    /** When this person sent an SOS that is still on, or 0. */
    sosAt(groupId, userId) {
      const at = this.sos.get(groupId).get(userId) ?? 0;
      return this.now() - at <= SOS_LIFETIME_MS ? at : 0;
    }
    /** The sender ends an SOS. The owner can too, in case the sender's phone has died. */
    endSos(actorId, groupId, userId) {
      const actor = this.activeMember(actorId, groupId);
      if (actorId !== userId && actor.role !== "owner") throw new AppError(403, "Only the person who sent this SOS, or the group owner, can end it.");
      if (!this.sos.get(groupId).delete(userId)) return false;
      this.events.dirty("SOS", 0);
      this.events.groupChanged(groupId);
      return true;
    }
    /** Any member can add a stop for the whole group. */
    addStop(userId, groupId, { name, lat, lng, radius }) {
      this.activeMember(userId, groupId);
      const stops = this.stops.get(groupId);
      if (stops.size >= MAX_STOPS) throw new AppError(409, `A group can have ${MAX_STOPS} stops. Remove one first.`);
      const stopId = this.crypto.id();
      stops.set(stopId, { stopId, groupId, name, lat, lng, radius, createdBy: userId, createdAt: this.now() });
      this.events.dirty("Stops", SOON);
      this.events.groupChanged(groupId);
      return { stopId };
    }
    removeStop(userId, groupId, stopId) {
      const member = this.activeMember(userId, groupId);
      const stop = this.stops.get(groupId).get(stopId);
      if (!stop) return;
      if (stop.createdBy !== userId && member.role !== "owner") {
        throw new AppError(403, "Only the person who added this stop, or the group owner, can remove it.");
      }
      this.stops.get(groupId).delete(stopId);
      for (const reached of this.arrivals.get(groupId).values()) delete reached[stopId];
      this.events.dirty("Stops", SOON);
      this.events.groupChanged(groupId);
    }
    /** Ends expired shares, and deletes positions older than a day and arrivals older than six hours. */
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
        for (const reached of this.arrivals.get(groupId).values()) {
          for (const [stopId, at] of Object.entries(reached)) {
            if (now - at > ARRIVAL_LIFETIME_MS) {
              delete reached[stopId];
              changed = true;
            }
          }
        }
        for (const [userId, startedAt] of this.sos.get(groupId)) {
          if (now - startedAt > SOS_LIFETIME_MS) {
            this.sos.get(groupId).delete(userId);
            this.events.dirty("SOS", 0);
            changed = true;
          }
        }
        if (changed) this.events.groupChanged(groupId);
      }
    }
    membership(userId, groupId) {
      const member = this.members.get(groupId)?.get(userId);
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
          const user = this.users.get(m.userId);
          const sharing = m.shareUntil > now;
          return {
            id: m.userId,
            name: user.name,
            photoUrl: user.photoUrl,
            owner: m.role === "owner",
            sharing,
            trip: this.trips.get(groupId).get(m.userId) ?? null,
            sosAt: this.sosAt(groupId, m.userId),
            replies: [...this.replies.get(groupId)].flatMap(([who, given]) => {
              const reply = given[m.userId];
              return reply && reply.sosAt === this.sosAt(groupId, m.userId) ? [{ userId: who, coming: reply.coming, at: reply.at }] : [];
            }).sort((a, b) => a.at - b.at),
            position: sharing ? this.positions.get(groupId).get(m.userId) ?? null : null
          };
        }),
        stops: [...this.stops.get(groupId).values()].map((s) => ({
          id: s.stopId,
          name: s.name,
          lat: s.lat,
          lng: s.lng,
          radius: s.radius,
          removable: owner || s.createdBy === userId,
          arrivals: [...this.arrivals.get(groupId)].flatMap(([who, reached]) => {
            const at = reached[s.stopId];
            return at !== void 0 && now - at <= ARRIVAL_LIFETIME_MS && this.members.get(groupId).has(who) ? [{ userId: who, at }] : [];
          }).sort((a, b) => a.at - b.at)
        })),
        pending: owner ? all.filter((m) => m.status === "pending").map((m) => {
          const user = this.users.get(m.userId);
          return { id: m.userId, name: user.name, email: user.email };
        }) : []
      };
    }
    /** Records each stop the first time this person comes within its radius. */
    checkStops(groupId, userId, previous, position) {
      const reached = this.arrivals.get(groupId).get(userId) ?? {};
      let news = false;
      for (const stop of this.stops.get(groupId).values()) {
        const at = reached[stop.stopId];
        if (at !== void 0 && position.updatedAt - at <= ARRIVAL_LIFETIME_MS) continue;
        const precise = (p) => p.accuracy <= Math.max(100, stop.radius);
        if (!precise(position)) continue;
        const joined = previous && precise(previous) && previous.updatedAt >= stop.createdAt && position.updatedAt - previous.updatedAt <= PATH_GAP;
        if (metersToPath(stop, joined ? previous : position, position) > stop.radius) continue;
        reached[stop.stopId] = position.updatedAt;
        news = true;
      }
      if (!news) return;
      this.arrivals.get(groupId).set(userId, reached);
      this.events.arrivalsChanged(groupId, userId, reached);
    }
    endSharing(member) {
      member.shareUntil = 0;
      this.positions.get(member.groupId).delete(member.userId);
      this.events.dirty("Members", 0);
      this.events.dirty("LastLocations", 0);
    }
    activeMember(userId, groupId) {
      const member = this.members.get(groupId)?.get(userId);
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
    const store2 = PropertiesService.getScriptProperties();
    const saved = store2.getProperty("SECRET");
    if (saved) return saved;
    const lock = LockService.getScriptLock();
    lock.waitLock(2e4);
    try {
      const raced = store2.getProperty("SECRET");
      if (raced) return raced;
      const fresh = Utilities.getUuid() + Utilities.getUuid();
      store2.setProperty("SECRET", fresh);
      return fresh;
    } finally {
      lock.releaseLock();
    }
  }
  var encode = (bytes) => Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, "");
  var sign = (purpose, text2) => Utilities.computeHmacSha256Signature(`${purpose}:${text2}`, secret());
  function randomBytes(length) {
    const bytes = [];
    while (bytes.length < length) bytes.push(...sign("random", Utilities.getUuid() + Utilities.getUuid()));
    return Uint8Array.from(bytes.slice(0, length), (b) => b & 255);
  }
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
    return { id: `g:${claims.sub}`, name: (claims.name || claims.email).trim(), email: claims.email, photoUrl: claims.picture ?? "" };
  }
  function newSession(userId) {
    const body = `${userId}|${Date.now() + WEEK_MS}`;
    return `${body}|${encode(sign("session", body))}`;
  }
  var DAY_MS = 864e5;
  function renewSession(token) {
    const userId = readSession(token);
    const expires = Number(String(token).slice(userId.length + 1).split("|")[0]);
    return expires - Date.now() < WEEK_MS - DAY_MS ? newSession(userId) : null;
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

  // node_modules/@noble/ciphers/utils.js
  function isBytes(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
  }
  var atitle = (title) => title ? `"${title}" ` : "";
  function anumber(n, title = "") {
    if (typeof n !== "number")
      throw new TypeError(atitle(title) + "expected number, got " + typeof n);
    if (!Number.isSafeInteger(n) || n < 0)
      throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
    return n;
  }
  function abytes(value, length, title = "") {
    if (isBytes(value) && (length === void 0 || value.length === length))
      return value;
    if (length !== void 0)
      anumber(length, "length");
    const bytes = isBytes(value);
    const ofLen = length !== void 0 ? ` of length ${length}` : "";
    const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
    const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
    if (!bytes)
      throw new TypeError(message);
    throw new RangeError(message);
  }
  function clean(...arrays) {
    for (let i = 0; i < arrays.length; i++) {
      arrays[i].fill(0);
    }
  }
  var isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
  function byteSwap(word) {
    return word << 24 & 4278190080 | word << 8 & 16711680 | word >>> 8 & 65280 | word >>> 24 & 255;
  }
  function equalBytes(a, b) {
    a = abytes(a);
    b = abytes(b);
    if (a.length !== b.length)
      return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++)
      diff |= a[i] ^ b[i];
    return diff === 0;
  }
  function _checkExtraAAD(args, withAAD, start = 0) {
    for (let i = start; i < args.length; i++) {
      if (isBytes(args[i]))
        throw new TypeError(withAAD ? "AAD expected as a single argument" : "AAD not supported");
    }
  }
  function _consumeEncryption(consumed) {
    if (!consumed)
      return true;
    const error = new Error("cannot encrypt() twice with same key + nonce");
    Object.defineProperty(error, "code", { value: "ERR_CIPHER_ENCRYPT_TWICE" });
    throw error;
  }
  var wrapCipher = /* @__NO_SIDE_EFFECTS__ */ (params, constructor) => {
    function wrappedCipher(key, ...args) {
      abytes(key, void 0, "key");
      if (params.nonceLength !== void 0) {
        const nonce = args[0];
        abytes(nonce, params.varSizeNonce ? void 0 : params.nonceLength, "nonce");
        args[0] = copyBytes(nonce);
      }
      const tagl = params.tagLength;
      const aadStart = params.nonceLength !== void 0 ? 1 : 0;
      if (!params.withAAD)
        _checkExtraAAD(args, false, aadStart);
      if (params.withAAD && args[aadStart] !== void 0)
        abytes(args[aadStart], void 0, "AAD");
      const cipher = constructor(key, ...args);
      const checkOutput = (fnLength, output) => {
        if (output !== void 0) {
          if (fnLength !== 2)
            throw new TypeError("cipher output not supported");
          abytes(output, void 0, "output");
        }
      };
      let consumed = false;
      const wrCipher = {
        encrypt(data, output) {
          consumed = _consumeEncryption(consumed);
          abytes(data, void 0, "data");
          checkOutput(cipher.encrypt.length, output);
          return cipher.encrypt(data, output);
        },
        decrypt(data, output) {
          abytes(data, void 0, "data");
          if (tagl && data.length < tagl)
            throw new Error('"ciphertext" expected length >= tagLength=' + tagl);
          checkOutput(cipher.decrypt.length, output);
          return cipher.decrypt(data, output);
        }
      };
      return wrCipher;
    }
    Object.assign(wrappedCipher, params);
    return wrappedCipher;
  };
  function copyBytes(bytes) {
    abytes(bytes);
    const res = new Uint8Array(bytes.length);
    res.set(bytes);
    return res;
  }

  // node_modules/@noble/ciphers/_polyval.js
  var BLOCK_SIZE = 16;
  var BIG_THRESHOLD = 512;
  var R8 = /* @__PURE__ */ (() => {
    const t = new Int32Array(256);
    for (let i = 0; i < 256; i++) {
      let r = 0;
      for (let b = 0; b < 8; b++)
        if (i & 1 << b)
          r ^= 3774873600 >>> 7 - b;
      t[i] = r;
    }
    return t;
  })();
  var W0 = /* @__PURE__ */ new Int32Array(1024);
  var W1 = /* @__PURE__ */ new Int32Array(1024);
  var W2 = /* @__PURE__ */ new Int32Array(1024);
  var W3 = /* @__PURE__ */ new Int32Array(1024);
  var ST = /* @__PURE__ */ new Int32Array(4);
  var PAD = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE);
  var be32 = (b, i) => b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3];
  var rbe32 = (b, i) => b[i + 3] << 24 | b[i + 2] << 16 | b[i + 1] << 8 | b[i];
  var putBE32 = (o, off, v) => {
    o[off] = v >>> 24;
    o[off + 1] = v >>> 16;
    o[off + 2] = v >>> 8;
    o[off + 3] = v;
  };
  function fillTables(w0, w1, w2, w3, tables, bits, h0, h1, h2, h3) {
    const n = 1 << bits;
    for (let t = 0; t < tables; t++) {
      const off = t * n;
      w0[off] = 0;
      w1[off] = 0;
      w2[off] = 0;
      w3[off] = 0;
      for (let bit = n >>> 1; bit >= 1; bit >>>= 1) {
        const idx = off + bit;
        w0[idx] = h0;
        w1[idx] = h1;
        w2[idx] = h2;
        w3[idx] = h3;
        const m = -(h3 & 1);
        h3 = h3 >>> 1 | h2 << 31;
        h2 = h2 >>> 1 | h1 << 31;
        h1 = h1 >>> 1 | h0 << 31;
        h0 = h0 >>> 1 ^ 3774873600 & m;
      }
      for (let i = 2; i < n; i <<= 1) {
        const bi = off + i;
        const b0 = w0[bi];
        const b1 = w1[bi];
        const b2 = w2[bi];
        const b3 = w3[bi];
        for (let j = 1; j < i; j++) {
          const ji = off + j;
          const di = bi + j;
          w0[di] = b0 ^ w0[ji];
          w1[di] = b1 ^ w1[ji];
          w2[di] = b2 ^ w2[ji];
          w3[di] = b3 ^ w3[ji];
        }
      }
    }
  }
  function mulBlock(w0, w1, w2, w3, big, s0, s1, s2, s3) {
    let z0 = 0;
    let z1 = 0;
    let z2 = 0;
    let z3 = 0;
    for (let wi = 3; wi >= 0; wi--) {
      let w = wi === 3 ? s3 : wi === 2 ? s2 : wi === 1 ? s1 : s0;
      if (big) {
        if (wi < 3) {
          const a = z3;
          z3 = z2;
          z2 = z1;
          z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
          z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
        }
        const i0 = w >>> 24;
        const i1 = (w >>> 16 & 255) + 256;
        const i2 = (w >>> 8 & 255) + 512;
        const i3 = (w & 255) + 768;
        z0 ^= w0[i0] ^ w0[i1] ^ w0[i2] ^ w0[i3];
        z1 ^= w1[i0] ^ w1[i1] ^ w1[i2] ^ w1[i3];
        z2 ^= w2[i0] ^ w2[i1] ^ w2[i2] ^ w2[i3];
        z3 ^= w3[i0] ^ w3[i1] ^ w3[i2] ^ w3[i3];
      } else {
        for (let k = 0; k < 4; k++) {
          const r = R8[z3 & 255];
          z3 = z3 >>> 8 | z2 << 24;
          z2 = z2 >>> 8 | z1 << 24;
          z1 = z1 >>> 8 | z0 << 24;
          z0 = z0 >>> 8 ^ r;
          const hi = w >>> 4 & 15;
          const lo = (w & 15) + 16;
          z0 ^= w0[hi] ^ w0[lo];
          z1 ^= w1[hi] ^ w1[lo];
          z2 ^= w2[hi] ^ w2[lo];
          z3 ^= w3[hi] ^ w3[lo];
          w >>>= 8;
        }
      }
    }
    ST[0] = z0;
    ST[1] = z1;
    ST[2] = z2;
    ST[3] = z3;
  }
  function qm8ScratchBlocks(data, fullBytes, rev) {
    let s0 = ST[0], s1 = ST[1], s2 = ST[2], s3 = ST[3];
    if (!rev) {
      for (let p = 0; p < fullBytes; p += 16) {
        let i0 = s3 >>> 24 ^ data[p + 12], i1 = ((s3 >>> 16 ^ data[p + 13]) & 255) + 256;
        let i2 = ((s3 >>> 8 ^ data[p + 14]) & 255) + 512, i3 = ((s3 ^ data[p + 15]) & 255) + 768;
        let z0 = W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3], z1 = W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
        let z2 = W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3], z3 = W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
        let a = z3;
        z3 = z2;
        z2 = z1;
        z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
        z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
        i0 = s2 >>> 24 ^ data[p + 8];
        i1 = ((s2 >>> 16 ^ data[p + 9]) & 255) + 256;
        i2 = ((s2 >>> 8 ^ data[p + 10]) & 255) + 512;
        i3 = ((s2 ^ data[p + 11]) & 255) + 768;
        z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
        z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
        z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
        z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
        a = z3;
        z3 = z2;
        z2 = z1;
        z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
        z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
        i0 = s1 >>> 24 ^ data[p + 4];
        i1 = ((s1 >>> 16 ^ data[p + 5]) & 255) + 256;
        i2 = ((s1 >>> 8 ^ data[p + 6]) & 255) + 512;
        i3 = ((s1 ^ data[p + 7]) & 255) + 768;
        z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
        z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
        z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
        z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
        a = z3;
        z3 = z2;
        z2 = z1;
        z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
        z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
        i0 = s0 >>> 24 ^ data[p];
        i1 = ((s0 >>> 16 ^ data[p + 1]) & 255) + 256;
        i2 = ((s0 >>> 8 ^ data[p + 2]) & 255) + 512;
        i3 = ((s0 ^ data[p + 3]) & 255) + 768;
        s0 = z0 ^ W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
        s1 = z1 ^ W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
        s2 = z2 ^ W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
        s3 = z3 ^ W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      }
    } else {
      for (let p = 0; p < fullBytes; p += 16) {
        let i0 = s3 >>> 24 ^ data[p + 3], i1 = ((s3 >>> 16 ^ data[p + 2]) & 255) + 256;
        let i2 = ((s3 >>> 8 ^ data[p + 1]) & 255) + 512, i3 = ((s3 ^ data[p]) & 255) + 768;
        let z0 = W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3], z1 = W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
        let z2 = W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3], z3 = W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
        let a = z3;
        z3 = z2;
        z2 = z1;
        z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
        z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
        i0 = s2 >>> 24 ^ data[p + 7];
        i1 = ((s2 >>> 16 ^ data[p + 6]) & 255) + 256;
        i2 = ((s2 >>> 8 ^ data[p + 5]) & 255) + 512;
        i3 = ((s2 ^ data[p + 4]) & 255) + 768;
        z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
        z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
        z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
        z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
        a = z3;
        z3 = z2;
        z2 = z1;
        z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
        z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
        i0 = s1 >>> 24 ^ data[p + 11];
        i1 = ((s1 >>> 16 ^ data[p + 10]) & 255) + 256;
        i2 = ((s1 >>> 8 ^ data[p + 9]) & 255) + 512;
        i3 = ((s1 ^ data[p + 8]) & 255) + 768;
        z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
        z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
        z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
        z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
        a = z3;
        z3 = z2;
        z2 = z1;
        z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
        z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
        i0 = s0 >>> 24 ^ data[p + 15];
        i1 = ((s0 >>> 16 ^ data[p + 14]) & 255) + 256;
        i2 = ((s0 >>> 8 ^ data[p + 13]) & 255) + 512;
        i3 = ((s0 ^ data[p + 12]) & 255) + 768;
        s0 = z0 ^ W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
        s1 = z1 ^ W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
        s2 = z2 ^ W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
        s3 = z3 ^ W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      }
    }
    ST[0] = s0;
    ST[1] = s1;
    ST[2] = s2;
    ST[3] = s3;
  }
  function _ghashScratchInit(h0, h1, h2, h3, totalLen) {
    ST[0] = 0;
    ST[1] = 0;
    ST[2] = 0;
    ST[3] = 0;
    const big = totalLen > BIG_THRESHOLD;
    fillTables(W0, W1, W2, W3, big ? 4 : 2, big ? 8 : 4, h0, h1, h2, h3);
    return big ? 1024 : 32;
  }
  function _ghashScratchReset() {
    ST[0] = 0;
    ST[1] = 0;
    ST[2] = 0;
    ST[3] = 0;
  }
  function _ghashScratchUpdate(wipeLen, data, rev) {
    const len = data.length;
    const full = len - len % BLOCK_SIZE;
    if (full > 0) {
      if (wipeLen === 1024) {
        qm8ScratchBlocks(data, full, rev);
      } else {
        for (let p = 0; p < full; p += BLOCK_SIZE) {
          if (!rev) {
            mulBlock(W0, W1, W2, W3, false, ST[0] ^ be32(data, p), ST[1] ^ be32(data, p + 4), ST[2] ^ be32(data, p + 8), ST[3] ^ be32(data, p + 12));
          } else {
            mulBlock(W0, W1, W2, W3, false, ST[0] ^ rbe32(data, p + 12), ST[1] ^ rbe32(data, p + 8), ST[2] ^ rbe32(data, p + 4), ST[3] ^ rbe32(data, p));
          }
        }
      }
    }
    if (full < len) {
      PAD.fill(0);
      PAD.set(data.subarray(full));
      try {
        if (wipeLen === 1024)
          qm8ScratchBlocks(PAD, BLOCK_SIZE, rev);
        else if (!rev)
          mulBlock(W0, W1, W2, W3, false, ST[0] ^ be32(PAD, 0), ST[1] ^ be32(PAD, 4), ST[2] ^ be32(PAD, 8), ST[3] ^ be32(PAD, 12));
        else
          mulBlock(W0, W1, W2, W3, false, ST[0] ^ rbe32(PAD, 12), ST[1] ^ rbe32(PAD, 8), ST[2] ^ rbe32(PAD, 4), ST[3] ^ rbe32(PAD, 0));
      } finally {
        PAD.fill(0);
      }
    }
  }
  function _ghashScratchWord(wipeLen, w0, w1, w2, w3) {
    mulBlock(W0, W1, W2, W3, wipeLen === 1024, ST[0] ^ w0, ST[1] ^ w1, ST[2] ^ w2, ST[3] ^ w3);
  }
  function _ghashScratchState() {
    return ST;
  }
  function _ghashScratchDigest(out, off, m0, m1, m2, m3, rev) {
    putBE32(out, off, ST[0] ^ m0);
    putBE32(out, off + 4, ST[1] ^ m1);
    putBE32(out, off + 8, ST[2] ^ m2);
    putBE32(out, off + 12, ST[3] ^ m3);
    if (rev)
      out.subarray(off, off + BLOCK_SIZE).reverse();
  }
  function _ghashScratchWipe(wipeLen) {
    ST.fill(0);
    PAD.fill(0);
    W0.fill(0, 0, wipeLen);
    W1.fill(0, 0, wipeLen);
    W2.fill(0, 0, wipeLen);
    W3.fill(0, 0, wipeLen);
  }

  // node_modules/@noble/ciphers/aes.js
  var BLOCK_SIZE2 = 16;
  var POLY = 283;
  function validateKeyLength(key) {
    if (![16, 24, 32].includes(key.length))
      throw new Error('"aes key" expected Uint8Array of length 16/24/32, got length=' + key.length);
  }
  function mul2(n) {
    return n << 1 ^ POLY & -(n >> 7);
  }
  function mul(a, b) {
    let res = 0;
    for (; b > 0; b >>= 1) {
      res ^= a & -(b & 1);
      a = mul2(a);
    }
    return res;
  }
  var sbox = /* @__PURE__ */ (() => {
    const t = new Uint8Array(256);
    for (let i = 0, x = 1; i < 256; i++, x ^= mul2(x))
      t[i] = x;
    const box = new Uint8Array(256);
    box[0] = 99;
    for (let i = 0; i < 255; i++) {
      let x = t[255 - i];
      x |= x << 8;
      box[t[i]] = (x ^ x >> 4 ^ x >> 5 ^ x >> 6 ^ x >> 7 ^ 99) & 255;
    }
    clean(t);
    return box;
  })();
  var rotr32_8 = (n) => n << 24 | n >>> 8;
  var rotl32_8 = (n) => n << 8 | n >>> 24;
  var genEncT = (shift) => {
    const t = new Int32Array(256);
    for (let i = 0; i < 256; i++) {
      const s = sbox[i];
      let v = mul(s, 3) << 24 | s << 16 | s << 8 | mul(s, 2);
      for (let k = 0; k < shift; k++)
        v = rotl32_8(v);
      t[i] = v;
    }
    return t;
  };
  var TE0 = /* @__PURE__ */ genEncT(0);
  var TE1 = /* @__PURE__ */ genEncT(1);
  var TE2 = /* @__PURE__ */ genEncT(2);
  var TE3 = /* @__PURE__ */ genEncT(3);
  var xPowers = /* @__PURE__ */ (() => {
    const p = new Uint8Array(16);
    for (let i = 0, x = 1; i < 16; i++, x = mul2(x))
      p[i] = x;
    return p;
  })();
  var XK = /* @__PURE__ */ new Int32Array(60);
  var BLK = /* @__PURE__ */ new Int32Array(4);
  var IO_CHUNK = /* @__PURE__ */ new Int32Array(1024);
  var CTR_TAIL = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE2);
  var AEAD_TAG = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE2);
  var le32 = (b, i) => b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24;
  var putLE32 = (o, i, v) => {
    o[i] = v;
    o[i + 1] = v >>> 8;
    o[i + 2] = v >>> 16;
    o[i + 3] = v >>> 24;
  };
  var subWord = (w) => sbox[w & 255] | sbox[w >>> 8 & 255] << 8 | sbox[w >>> 16 & 255] << 16 | sbox[w >>> 24] << 24;
  function expandKeyInto(key, out) {
    abytes(key, void 0, "aes key");
    validateKeyLength(key);
    const len = key.length;
    const nk = len >>> 2;
    const totalWords = len + 28;
    for (let i = 0, p = 0; i < nk; i++, p += 4)
      out[i] = le32(key, p);
    for (let i = nk; i < totalWords; i++) {
      let t = out[i - 1];
      if (i % nk === 0)
        t = subWord(rotr32_8(t)) ^ xPowers[i / nk - 1];
      else if (nk > 6 && (i & 7) === 4)
        t = subWord(t);
      out[i] = out[i - nk] ^ t;
    }
    return totalWords;
  }
  function aesEncBlockXK(s0, s1, s2, s3, totalWords) {
    const rkEnd = totalWords - 4;
    s0 ^= XK[0];
    s1 ^= XK[1];
    s2 ^= XK[2];
    s3 ^= XK[3];
    let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
    for (let k = 4; k < rkEnd - 4; k += 8) {
      t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ XK[k];
      t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ XK[k + 1];
      t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ XK[k + 2];
      t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ XK[k + 3];
      s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ XK[k + 4];
      s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ XK[k + 5];
      s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ XK[k + 6];
      s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ XK[k + 7];
    }
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ XK[rkEnd - 4];
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ XK[rkEnd - 3];
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ XK[rkEnd - 2];
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ XK[rkEnd - 1];
    BLK[0] = (sbox[t0 & 255] | sbox[t1 >>> 8 & 255] << 8 | sbox[t2 >>> 16 & 255] << 16 | sbox[t3 >>> 24] << 24) ^ XK[rkEnd];
    BLK[1] = (sbox[t1 & 255] | sbox[t2 >>> 8 & 255] << 8 | sbox[t3 >>> 16 & 255] << 16 | sbox[t0 >>> 24] << 24) ^ XK[rkEnd + 1];
    BLK[2] = (sbox[t2 & 255] | sbox[t3 >>> 8 & 255] << 8 | sbox[t0 >>> 16 & 255] << 16 | sbox[t1 >>> 24] << 24) ^ XK[rkEnd + 2];
    BLK[3] = (sbox[t3 & 255] | sbox[t0 >>> 8 & 255] << 8 | sbox[t1 >>> 16 & 255] << 16 | sbox[t2 >>> 24] << 24) ^ XK[rkEnd + 3];
  }
  function ctrChunkR12Univ(r1_t0_base, u0_base, u1_base, u2_base, u3_base, lo, kb, isCtrLE, src32, dst32, p, end, o) {
    const m0 = XK[o], m1 = XK[o + 1], m2 = XK[o + 2], m3 = XK[o + 3];
    const m4 = XK[o + 4], m5 = XK[o + 5], m6 = XK[o + 6], m7 = XK[o + 7];
    const m8 = XK[o + 8], m9 = XK[o + 9], m10 = XK[o + 10], m11 = XK[o + 11];
    const m12 = XK[o + 12], m13 = XK[o + 13], m14 = XK[o + 14], m15 = XK[o + 15];
    const m16 = XK[o + 16], m17 = XK[o + 17], m18 = XK[o + 18], m19 = XK[o + 19];
    const m20 = XK[o + 20], m21 = XK[o + 21], m22 = XK[o + 22], m23 = XK[o + 23];
    const m24 = XK[o + 24], m25 = XK[o + 25], m26 = XK[o + 26], m27 = XK[o + 27];
    const m28 = XK[o + 28], m29 = XK[o + 29], m30 = XK[o + 30], m31 = XK[o + 31];
    const k12 = XK[12], k13 = XK[13], k14 = XK[14], k15 = XK[15];
    const k16 = XK[16], k17 = XK[17], k18 = XK[18], k19 = XK[19];
    const k20 = XK[20], k21 = XK[21], k22 = XK[22], k23 = XK[23];
    const k24 = XK[24], k25 = XK[25], k26 = XK[26], k27 = XK[27];
    for (; p < end; p += 4, lo++) {
      const rt0 = r1_t0_base ^ (isCtrLE ? TE0[lo ^ kb] : TE3[lo ^ kb]);
      let s0 = u0_base ^ TE0[rt0 & 255];
      let s1 = u1_base ^ TE3[rt0 >>> 24];
      let s2 = u2_base ^ TE2[rt0 >>> 16 & 255];
      let s3 = u3_base ^ TE1[rt0 >>> 8 & 255];
      let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
      if (o > 12) {
        t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ k12;
        t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ k13;
        t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ k14;
        t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ k15;
        s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ k16;
        s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ k17;
        s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ k18;
        s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ k19;
        if (o > 20) {
          t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ k20;
          t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ k21;
          t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ k22;
          t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ k23;
          s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ k24;
          s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ k25;
          s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ k26;
          s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ k27;
        }
      }
      t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m0;
      t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m1;
      t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m2;
      t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m3;
      s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m4;
      s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m5;
      s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m6;
      s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m7;
      t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m8;
      t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m9;
      t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m10;
      t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m11;
      s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m12;
      s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m13;
      s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m14;
      s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m15;
      t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m16;
      t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m17;
      t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m18;
      t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m19;
      s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m20;
      s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m21;
      s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m22;
      s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m23;
      t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m24;
      t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m25;
      t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m26;
      t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m27;
      dst32[p] = src32[p] ^ (sbox[t0 & 255] | sbox[t1 >>> 8 & 255] << 8 | sbox[t2 >>> 16 & 255] << 16 | sbox[t3 >>> 24] << 24) ^ m28;
      dst32[p + 1] = src32[p + 1] ^ (sbox[t1 & 255] | sbox[t2 >>> 8 & 255] << 8 | sbox[t3 >>> 16 & 255] << 16 | sbox[t0 >>> 24] << 24) ^ m29;
      dst32[p + 2] = src32[p + 2] ^ (sbox[t2 & 255] | sbox[t3 >>> 8 & 255] << 8 | sbox[t0 >>> 16 & 255] << 16 | sbox[t1 >>> 24] << 24) ^ m30;
      dst32[p + 3] = src32[p + 3] ^ (sbox[t3 & 255] | sbox[t0 >>> 8 & 255] << 8 | sbox[t1 >>> 16 & 255] << 16 | sbox[t2 >>> 24] << 24) ^ m31;
    }
  }
  function ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, src32, dst32, n32) {
    let ctrNum = (isCtrLE ? c0 : byteSwap(c3)) >>> 0;
    if (n32 <= 8) {
      for (let p2 = 0; p2 < n32; p2 += 4) {
        if (isCtrLE)
          c0 = ctrNum;
        else
          c3 = byteSwap(ctrNum);
        aesEncBlockXK(c0, c1, c2, c3, totalWords);
        dst32[p2] = src32[p2] ^ BLK[0];
        dst32[p2 + 1] = src32[p2 + 1] ^ BLK[1];
        dst32[p2 + 2] = src32[p2 + 2] ^ BLK[2];
        dst32[p2 + 3] = src32[p2 + 3] ^ BLK[3];
        ctrNum = ctrNum + 1 >>> 0;
        if (!isCtr32 && !isCtrLE && ctrNum === 0) {
          const w2 = byteSwap(c2) + 1 >>> 0;
          c2 = byteSwap(w2);
          if (w2 === 0) {
            const w1 = byteSwap(c1) + 1 >>> 0;
            c1 = byteSwap(w1);
            if (w1 === 0)
              c0 = byteSwap(byteSwap(c0) + 1 >>> 0);
          }
        }
      }
      if (isCtrLE)
        c0 = ctrNum;
      else
        c3 = byteSwap(ctrNum);
      BLK[0] = c0;
      BLK[1] = c1;
      BLK[2] = c2;
      BLK[3] = c3;
      return;
    }
    const k0 = XK[0], k1 = XK[1], k2 = XK[2], k3 = XK[3];
    const k4 = XK[4], k5 = XK[5], k6 = XK[6], k7 = XK[7];
    const k8 = XK[8], k9 = XK[9], k10 = XK[10], k11 = XK[11];
    const o = totalWords - 32;
    const kb = isCtrLE ? k0 & 255 : k3 >>> 24;
    let r1_t0_base, r1_t1_part, r1_t2_part, r1_t3_part;
    if (isCtrLE) {
      const s1c = c1 ^ k1, s2c = c2 ^ k2, s3c = c3 ^ k3;
      r1_t0_base = TE1[s1c >>> 8 & 255] ^ TE2[s2c >>> 16 & 255] ^ TE3[s3c >>> 24] ^ k4;
      r1_t1_part = TE0[s1c & 255] ^ TE1[s2c >>> 8 & 255] ^ TE2[s3c >>> 16 & 255] ^ k5;
      r1_t2_part = TE0[s2c & 255] ^ TE1[s3c >>> 8 & 255] ^ TE3[s1c >>> 24] ^ k6;
      r1_t3_part = TE0[s3c & 255] ^ TE2[s1c >>> 16 & 255] ^ TE3[s2c >>> 24] ^ k7;
    } else {
      const s0c = c0 ^ k0, s1c = c1 ^ k1, s2c = c2 ^ k2;
      r1_t0_base = TE0[s0c & 255] ^ TE1[s1c >>> 8 & 255] ^ TE2[s2c >>> 16 & 255] ^ k4;
      r1_t1_part = TE0[s1c & 255] ^ TE1[s2c >>> 8 & 255] ^ TE3[s0c >>> 24] ^ k5;
      r1_t2_part = TE0[s2c & 255] ^ TE2[s0c >>> 16 & 255] ^ TE3[s1c >>> 24] ^ k6;
      r1_t3_part = TE1[s0c >>> 8 & 255] ^ TE2[s1c >>> 16 & 255] ^ TE3[s2c >>> 24] ^ k7;
    }
    let p = 0;
    while (p < n32) {
      const lo = ctrNum & 255;
      const remWords = 256 - lo << 2;
      const end = p + remWords < n32 ? p + remWords : n32;
      let t1i, t2i, t3i;
      if (isCtrLE) {
        const s0i = ctrNum ^ k0;
        t1i = r1_t1_part ^ TE3[s0i >>> 24];
        t2i = r1_t2_part ^ TE2[s0i >>> 16 & 255];
        t3i = r1_t3_part ^ TE1[s0i >>> 8 & 255];
      } else {
        const s3i = byteSwap(ctrNum) ^ k3;
        t1i = r1_t1_part ^ TE2[s3i >>> 16 & 255];
        t2i = r1_t2_part ^ TE1[s3i >>> 8 & 255];
        t3i = r1_t3_part ^ TE0[s3i & 255];
      }
      const u0_base = TE1[t1i >>> 8 & 255] ^ TE2[t2i >>> 16 & 255] ^ TE3[t3i >>> 24] ^ k8;
      const u1_base = TE0[t1i & 255] ^ TE1[t2i >>> 8 & 255] ^ TE2[t3i >>> 16 & 255] ^ k9;
      const u2_base = TE0[t2i & 255] ^ TE1[t3i >>> 8 & 255] ^ TE3[t1i >>> 24] ^ k10;
      const u3_base = TE0[t3i & 255] ^ TE2[t1i >>> 16 & 255] ^ TE3[t2i >>> 24] ^ k11;
      ctrChunkR12Univ(r1_t0_base, u0_base, u1_base, u2_base, u3_base, lo, kb, isCtrLE, src32, dst32, p, end, o);
      const blocksDone = end - p >>> 2;
      const nextCtr = ctrNum + blocksDone >>> 0;
      if (!isCtr32 && !isCtrLE && nextCtr < ctrNum) {
        const w2 = byteSwap(c2) + 1 >>> 0;
        c2 = byteSwap(w2);
        if (w2 === 0) {
          const w1 = byteSwap(c1) + 1 >>> 0;
          c1 = byteSwap(w1);
          if (w1 === 0)
            c0 = byteSwap(byteSwap(c0) + 1 >>> 0);
        }
        const s0c = c0 ^ k0, s1c = c1 ^ k1, s2c = c2 ^ k2;
        r1_t0_base = TE0[s0c & 255] ^ TE1[s1c >>> 8 & 255] ^ TE2[s2c >>> 16 & 255] ^ k4;
        r1_t1_part = TE0[s1c & 255] ^ TE1[s2c >>> 8 & 255] ^ TE3[s0c >>> 24] ^ k5;
        r1_t2_part = TE0[s2c & 255] ^ TE2[s0c >>> 16 & 255] ^ TE3[s1c >>> 24] ^ k6;
        r1_t3_part = TE1[s0c >>> 8 & 255] ^ TE2[s1c >>> 16 & 255] ^ TE3[s2c >>> 24] ^ k7;
      }
      ctrNum = nextCtr;
      p = end;
    }
    if (isCtrLE)
      c0 = ctrNum;
    else
      c3 = byteSwap(ctrNum);
    BLK[0] = c0;
    BLK[1] = c1;
    BLK[2] = c2;
    BLK[3] = c3;
  }
  var MAX_ALIGNED_CHUNK = 1073741824;
  function ctrCoreXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, src, dst) {
    const len = src.length;
    const full = len - len % BLOCK_SIZE2;
    if (full > 0) {
      if (isLE && ((src.byteOffset | dst.byteOffset) & 3) === 0) {
        let off = 0;
        while (off < full) {
          const chunk = full - off > MAX_ALIGNED_CHUNK ? MAX_ALIGNED_CHUNK : full - off;
          const n32 = chunk >>> 2;
          const s32 = new Int32Array(src.buffer, src.byteOffset + off, n32);
          const d32 = new Int32Array(dst.buffer, dst.byteOffset + off, n32);
          ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, s32, d32, n32);
          c0 = BLK[0];
          c1 = BLK[1];
          c2 = BLK[2];
          c3 = BLK[3];
          off += chunk;
        }
      } else {
        try {
          let off = 0;
          while (off < full) {
            const chunk = full - off > 4096 ? 4096 : full - off;
            const n32 = chunk >>> 2;
            for (let i = 0, p = off; i < n32; i++, p += 4)
              IO_CHUNK[i] = le32(src, p);
            ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, IO_CHUNK, IO_CHUNK, n32);
            c0 = BLK[0];
            c1 = BLK[1];
            c2 = BLK[2];
            c3 = BLK[3];
            for (let i = 0, p = off; i < n32; i++, p += 4)
              putLE32(dst, p, IO_CHUNK[i]);
            off += chunk;
          }
        } finally {
          IO_CHUNK.fill(0);
        }
      }
    }
    if (full < len) {
      aesEncBlockXK(c0, c1, c2, c3, totalWords);
      try {
        putLE32(CTR_TAIL, 0, BLK[0]);
        putLE32(CTR_TAIL, 4, BLK[1]);
        putLE32(CTR_TAIL, 8, BLK[2]);
        putLE32(CTR_TAIL, 12, BLK[3]);
        for (let i = full, pos = 0; i < len; i++, pos++)
          dst[i] = src[i] ^ CTR_TAIL[pos];
      } finally {
        CTR_TAIL.fill(0);
      }
    }
    BLK[0] = c0;
    BLK[1] = c1;
    BLK[2] = c2;
    BLK[3] = c3;
  }
  function feedAeadLengths(wipeLen, aadLen, dataLen, rev) {
    const aBits = aadLen * 8;
    const dBits = dataLen * 8;
    const ahi = Math.floor(aBits / 4294967296) | 0;
    const alo = aBits | 0;
    const dhi = Math.floor(dBits / 4294967296) | 0;
    const dlo = dBits | 0;
    if (rev)
      _ghashScratchWord(wipeLen, dhi, dlo, ahi, alo);
    else
      _ghashScratchWord(wipeLen, ahi, alo, dhi, dlo);
  }
  var gcm = /* @__PURE__ */ wrapCipher({ blockSize: 16, nonceLength: 12, tagLength: 16, withAAD: true, varSizeNonce: true }, function aesgcm(key, nonce, AAD, ...extra) {
    _checkExtraAAD(extra, true);
    if (nonce.length < 8)
      throw new Error("aes/gcm: invalid nonce length");
    const tagLength = 16;
    const is96 = nonce.length === 12;
    function initGcm(tw, dataLen) {
      const aadLen = AAD ? AAD.length : 0;
      aesEncBlockXK(0, 0, 0, 0, tw);
      const macLen = is96 ? dataLen + aadLen : dataLen + aadLen + nonce.length;
      const wipeLen = _ghashScratchInit(byteSwap(BLK[0]), byteSwap(BLK[1]), byteSwap(BLK[2]), byteSwap(BLK[3]), macLen);
      let j0;
      let j1;
      let j2;
      let j3;
      if (is96) {
        j0 = le32(nonce, 0);
        j1 = le32(nonce, 4);
        j2 = le32(nonce, 8);
        j3 = 16777216;
      } else {
        _ghashScratchUpdate(wipeLen, nonce, false);
        const nb = nonce.length * 8;
        _ghashScratchWord(wipeLen, 0, 0, Math.floor(nb / 4294967296) | 0, nb | 0);
        const st = _ghashScratchState();
        j0 = byteSwap(st[0]);
        j1 = byteSwap(st[1]);
        j2 = byteSwap(st[2]);
        j3 = byteSwap(st[3]);
        _ghashScratchReset();
      }
      aesEncBlockXK(j0, j1, j2, j3, tw);
      const tm0 = byteSwap(BLK[0]);
      const tm1 = byteSwap(BLK[1]);
      const tm2 = byteSwap(BLK[2]);
      const tm3 = byteSwap(BLK[3]);
      const c3 = byteSwap(byteSwap(j3) + 1 >>> 0);
      return { wipeLen, aadLen, j0, j1, j2, c3, tm0, tm1, tm2, tm3 };
    }
    return {
      encrypt(plaintext) {
        const len = plaintext.length;
        let wipeLen = 0;
        try {
          const tw = expandKeyInto(key, XK);
          const out = new Uint8Array(len + tagLength);
          const g = initGcm(tw, len);
          wipeLen = g.wipeLen;
          const ct = out.subarray(0, len);
          ctrCoreXK(tw, false, true, g.j0, g.j1, g.j2, g.c3, plaintext, ct);
          if (AAD && g.aadLen)
            _ghashScratchUpdate(wipeLen, AAD, false);
          if (len)
            _ghashScratchUpdate(wipeLen, ct, false);
          feedAeadLengths(wipeLen, g.aadLen, len, false);
          _ghashScratchDigest(out, len, g.tm0, g.tm1, g.tm2, g.tm3, false);
          return out;
        } finally {
          XK.fill(0);
          BLK.fill(0);
          if (wipeLen)
            _ghashScratchWipe(wipeLen);
        }
      },
      decrypt(ciphertext) {
        const data = ciphertext.subarray(0, -tagLength);
        const passedTag = ciphertext.subarray(-tagLength);
        const len = data.length;
        let wipeLen = 0;
        try {
          const tw = expandKeyInto(key, XK);
          const g = initGcm(tw, len);
          wipeLen = g.wipeLen;
          if (AAD && g.aadLen)
            _ghashScratchUpdate(wipeLen, AAD, false);
          if (len)
            _ghashScratchUpdate(wipeLen, data, false);
          feedAeadLengths(wipeLen, g.aadLen, len, false);
          _ghashScratchDigest(AEAD_TAG, 0, g.tm0, g.tm1, g.tm2, g.tm3, false);
          if (!equalBytes(AEAD_TAG, passedTag))
            throw new Error("aes-gcm: invalid tag");
          const out = new Uint8Array(len);
          ctrCoreXK(tw, false, true, g.j0, g.j1, g.j2, g.c3, data, out);
          return out;
        } finally {
          XK.fill(0);
          BLK.fill(0);
          AEAD_TAG.fill(0);
          if (wipeLen)
            _ghashScratchWipe(wipeLen);
        }
      }
    };
  });

  // node_modules/@noble/hashes/utils.js
  function isBytes2(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
  }
  var atitle2 = (title) => title ? `"${title}" ` : "";
  function anumber2(n, title = "") {
    if (typeof n !== "number")
      throw new TypeError(atitle2(title) + "expected number, got " + typeof n);
    if (!Number.isSafeInteger(n) || n < 0)
      throw new RangeError(atitle2(title) + "expected integer >= 0, got " + n);
    return n;
  }
  function _checkOutputLength(length, title = "outputLen") {
    anumber2(length, title);
    if (length >= 2 ** 29)
      throw new RangeError(atitle2(title) + "expected fewer than 2^29 bytes");
    return length;
  }
  function abool2(value, title = "") {
    if (typeof value !== "boolean")
      throw new TypeError(atitle2(title) + "expected boolean, got type=" + typeof value);
    return value;
  }
  function abytes2(value, length, title = "") {
    if (isBytes2(value) && (length === void 0 || value.length === length))
      return value;
    if (length !== void 0)
      anumber2(length, "length");
    const bytes = isBytes2(value);
    const ofLen = length !== void 0 ? ` of length ${length}` : "";
    const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
    const message = atitle2(title) + "expected Uint8Array" + ofLen + ", got " + got;
    if (!bytes)
      throw new TypeError(message);
    throw new RangeError(message);
  }
  function ahash(h) {
    if (typeof h !== "function" || typeof h.create !== "function")
      throw new TypeError("expected hash wrapped by utils.createHasher");
    if (Object.prototype.hasOwnProperty.call(h, "tupleMode") && h.tupleMode)
      throw new TypeError("expected a byte-stream hash");
    anumber2(h.outputLen);
    anumber2(h.blockLen);
    if (h.outputLen < 1 || h.blockLen < 1)
      throw new Error("hash blockLen / outputLen must be >= 1");
  }
  function aexists2(instance, checkFinished = true) {
    if (checkFinished !== true && checkFinished !== false)
      throw new TypeError('"checkFinished" expected boolean, got type=' + typeof checkFinished);
    if (instance.destroyed)
      throw new Error("hash was destroyed");
    if (checkFinished && instance.finished)
      throw new Error("digest() was already called");
  }
  function aoutput(out, instance) {
    abytes2(out, void 0, "output");
    const min = instance.outputLen;
    if (!(out.length >= min)) {
      throw new RangeError('"output" expected length >= ' + min);
    }
  }
  function clean2(...arrays) {
    for (let i = 0; i < arrays.length; i++) {
      arrays[i].fill(0);
    }
  }
  function createView(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
  }
  var hasHexBuiltin = /* @__PURE__ */ (() => (
    // @ts-ignore
    typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function"
  ))();
  var hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
  function bytesToHex(bytes) {
    abytes2(bytes);
    if (hasHexBuiltin)
      return bytes.toHex();
    const batch = [];
    let hex = "";
    for (const byte of bytes) {
      batch.push(hexes[byte]);
      if (batch.length === 4096) {
        hex += batch.join("");
        batch.length = 0;
      }
    }
    return hex + batch.join("");
  }
  function asciiToBase16(ch) {
    return ch >= 48 && ch <= 57 ? ch - 48 : ch >= 65 && ch <= 70 ? ch - (65 - 10) : ch >= 97 && ch <= 102 ? ch - (97 - 10) : void 0;
  }
  function hexToBytes(hex) {
    if (typeof hex !== "string")
      throw new TypeError("hex string expected, got " + typeof hex);
    if (hasHexBuiltin) {
      try {
        return Uint8Array.fromHex(hex);
      } catch (error) {
        if (error instanceof SyntaxError)
          throw new RangeError(error.message);
        throw error;
      }
    }
    const hl = hex.length;
    const al = hl / 2;
    if (hl % 2)
      throw new RangeError("hex string expected, got unpadded hex of length " + hl);
    const array = new Uint8Array(al);
    for (let ai = 0, hi = 0; ai < al; ai++, hi += 2) {
      const n1 = asciiToBase16(hex.charCodeAt(hi));
      const n2 = asciiToBase16(hex.charCodeAt(hi + 1));
      if (n1 === void 0 || n2 === void 0) {
        const char = hex[hi] + hex[hi + 1];
        throw new RangeError('hex string expected, got non-hex character "' + char + '" at index ' + hi);
      }
      array[ai] = n1 * 16 + n2;
    }
    return array;
  }
  function concatBytes2(...arrays) {
    let sum = 0;
    for (let i = 0; i < arrays.length; i++) {
      const a = arrays[i];
      abytes2(a);
      sum += a.length;
    }
    const res = new Uint8Array(sum);
    for (let i = 0, pad = 0; i < arrays.length; i++) {
      const a = arrays[i];
      res.set(a, pad);
      pad += a.length;
    }
    return res;
  }
  function _hashOnce(hash, message) {
    try {
      _checkOutputLength(hash.outputLen);
      return hash.update(message).digest();
    } catch (error) {
      hash.destroy();
      throw error;
    }
  }
  function _digestOutput(hash) {
    let out;
    try {
      out = new Uint8Array(_checkOutputLength(hash.outputLen));
      hash.digestInto(out);
      return out;
    } catch (error) {
      if (out)
        clean2(out);
      hash.destroy();
      throw error;
    }
  }
  function _wrapShortHash(stateful, maxLen, direct, onlyDefaultOpts = false) {
    const U8_PROTOTYPE = Uint8Array.prototype;
    const GET_PROTOTYPE = Object.getPrototypeOf;
    const IS_VIEW = ArrayBuffer.isView;
    const HAS_OWN = Object.prototype.hasOwnProperty;
    const GET_TAG = Object.getOwnPropertyDescriptor(GET_PROTOTYPE(U8_PROTOTYPE), Symbol.toStringTag).get;
    const oneShot = (msg, opts) => (
      // These intrinsic checks cannot invoke input-controlled code: Proxies fail isView before
      // getPrototypeOf, while subclasses, Buffer, cross-realm views, and forged metadata stay on the
      // stateful path. Passing all checks guarantees a plain Uint8Array, so abytes(msg) is skipped.
      onlyDefaultOpts && opts !== void 0 || !IS_VIEW(msg) || GET_PROTOTYPE(msg) !== U8_PROTOTYPE || GET_TAG.call(msg) !== "Uint8Array" || HAS_OWN.call(msg, "length") || HAS_OWN.call(msg, "buffer") || HAS_OWN.call(msg, "byteOffset") || HAS_OWN.call(msg, "byteLength") || msg.length > maxLen ? stateful(msg, opts) : direct(msg, msg.length)
    );
    return Object.freeze(Object.assign(oneShot, stateful));
  }
  function _initHasher(hashC, hashCons, info) {
    const tmp = hashCons(void 0);
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.canXOF = tmp.canXOF;
    hashC.create = (opts) => hashCons(opts);
    if (info)
      Object.assign(hashC, info);
    return Object.freeze(hashC);
  }
  function _createHasher(hashCons, info) {
    const hashC = (msg, opts) => {
      const h = hashCons(opts);
      try {
        return h.update(msg).digest();
      } catch (error) {
        h.destroy();
        throw error;
      }
    };
    return _initHasher(hashC, hashCons, info);
  }
  function randomBytes2(bytesLength = 32) {
    anumber2(bytesLength, "bytesLength");
    const cr = typeof globalThis === "object" ? globalThis.crypto : null;
    if (typeof cr?.getRandomValues !== "function")
      throw new Error("crypto.getRandomValues must be defined");
    if (bytesLength > 65536)
      throw new RangeError(`"bytesLength" expected <= 65536, got ${bytesLength}`);
    return cr.getRandomValues(new Uint8Array(bytesLength));
  }
  var oidNist = (suffix) => ({
    // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
    // Larger suffix values would need base-128 OID encoding and a different length byte.
    oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
  });

  // node_modules/@noble/hashes/hmac.js
  var _HMAC = class {
    constructor(hash, key) {
      __publicField(this, "oHash");
      __publicField(this, "iHash");
      __publicField(this, "blockLen");
      __publicField(this, "outputLen");
      __publicField(this, "canXOF", false);
      __publicField(this, "finished", false);
      __publicField(this, "destroyed", false);
      ahash(hash);
      abytes2(key, void 0, "key");
      this.iHash = hash.create();
      if (typeof this.iHash.update !== "function")
        throw new Error("expected Hash instance");
      this.blockLen = this.iHash.blockLen;
      this.outputLen = this.iHash.outputLen;
      const blockLen = this.blockLen;
      const pad = new Uint8Array(blockLen);
      let hashedKey;
      let oHash;
      try {
        if (key.length > blockLen) {
          const keyHash = hash.create();
          try {
            hashedKey = new Uint8Array(_checkOutputLength(keyHash.outputLen));
            keyHash.update(key).digestInto(hashedKey);
          } finally {
            keyHash.destroy();
          }
        }
        pad.set(hashedKey ?? key);
        for (let i = 0; i < pad.length; i++)
          pad[i] ^= 54;
        this.iHash.update(pad);
        this.oHash = oHash = hash.create();
        for (let i = 0; i < pad.length; i++)
          pad[i] ^= 54 ^ 92;
        oHash.update(pad);
      } catch (error) {
        this.iHash.destroy();
        oHash?.destroy();
        throw error;
      } finally {
        clean2(pad);
        if (hashedKey)
          clean2(hashedKey);
      }
    }
    update(buf) {
      aexists2(this);
      this.iHash.update(buf);
      return this;
    }
    digestInto(out) {
      aexists2(this);
      aoutput(out, this);
      this.finished = true;
      const buf = out.subarray(0, this.outputLen);
      this.iHash.digestInto(buf);
      this.oHash.update(buf);
      this.oHash.digestInto(buf);
      this.destroy();
    }
    digest() {
      aexists2(this);
      return _digestOutput(this);
    }
    _cloneInto(to) {
      const existing = to;
      to || (to = Object.create(Object.getPrototypeOf(this), {}));
      const { oHash, iHash, finished, destroyed, blockLen, outputLen, canXOF } = this;
      to = to;
      to.finished = finished;
      to.destroyed = destroyed;
      to.blockLen = blockLen;
      to.outputLen = outputLen;
      to.canXOF = canXOF;
      to.oHash = oHash._cloneInto(existing?.oHash);
      to.iHash = iHash._cloneInto(existing?.iHash);
      return to;
    }
    clone() {
      return this._cloneInto();
    }
    destroy() {
      this.destroyed = true;
      this.oHash.destroy();
      this.iHash.destroy();
    }
  };
  var hmac = /* @__PURE__ */ (() => {
    const hmac_ = ((hash, key, message) => _hashOnce(new _HMAC(hash, key), message));
    hmac_.create = (hash, key) => new _HMAC(hash, key);
    return hmac_;
  })();

  // node_modules/@noble/curves/utils.js
  function aarray(item, title, inner = () => {
  }) {
    if (!Array.isArray(item))
      throw new TypeError(`"${title}" expected array, got type=${typeof item}`);
    for (let i = 0; i < item.length; i++)
      inner(item[i], `${title}[${i}]`);
    return item;
  }
  var abytes3 = (value, length, title) => abytes2(value, length, title);
  var anumber3 = anumber2;
  function astring(value, title = "") {
    if (typeof value !== "string") {
      const prefix = title && `"${title}" `;
      throw new TypeError(prefix + "expected string, got type=" + typeof value);
    }
    return value;
  }
  function aobject(value, title = "object") {
    if (value === null || typeof value !== "object" || Array.isArray(value) || ArrayBuffer.isView(value) || Object.prototype.toString.call(value) !== "[object Object]")
      throw new TypeError(title === "object" ? "expected valid options object" : `"${title}" expected object, got type=${typeof value}`);
    return value;
  }
  var hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function _getOwnOption(options, key) {
    const o = options;
    if (hasOwn(o, key))
      return options[key];
    if (!(key in o))
      return void 0;
    for (let p = Object.getPrototypeOf(o); p !== null; p = Object.getPrototypeOf(p)) {
      if (!hasOwn(p, key))
        continue;
      if (p === Object.prototype)
        return void 0;
      throw new TypeError(`param "${String(key)}" is invalid: expected own property`);
    }
    return void 0;
  }
  function afunction(value, title) {
    if (typeof value !== "function")
      throw new TypeError(`"${title}" is invalid: expected function, got ${typeof value}`);
    return value;
  }
  var bytesToHex2 = bytesToHex;
  var concatBytes3 = (...arrays) => concatBytes2(...arrays);
  var hexToBytes2 = (hex) => hexToBytes(hex);
  var isBytes3 = isBytes2;
  var randomBytes3 = (bytesLength) => randomBytes2(bytesLength);
  var _0n = /* @__PURE__ */ BigInt(0);
  var _1n = /* @__PURE__ */ BigInt(1);
  var atitle3 = (title) => title ? `"${title}" ` : "";
  function abool3(value, title = "") {
    if (typeof value !== "boolean")
      throw new TypeError(atitle3(title) + "expected boolean, got type=" + typeof value);
    return value;
  }
  function abignumber(n) {
    if (typeof n === "bigint") {
      if (!isPosBig(n))
        throw new RangeError("positive bigint expected, got " + n);
    } else
      anumber3(n);
    return n;
  }
  function asafenumber(value, title = "") {
    if (typeof value !== "number") {
      const prefix = title && `"${title}" `;
      throw new TypeError(prefix + "expected number, got type=" + typeof value);
    }
    if (!Number.isSafeInteger(value)) {
      const prefix = title && `"${title}" `;
      throw new RangeError(prefix + "expected safe integer, got " + value);
    }
  }
  function numberToHexUnpadded(num) {
    const hex = abignumber(num).toString(16);
    return hex.length & 1 ? "0" + hex : hex;
  }
  function hexToNumber(hex) {
    if (typeof hex !== "string")
      throw new TypeError("hex string expected, got " + typeof hex);
    return hex === "" ? _0n : BigInt("0x" + hex);
  }
  function bytesToNumberBE(bytes) {
    return hexToNumber(bytesToHex(bytes));
  }
  function bytesToNumberLE(bytes) {
    return hexToNumber(bytesToHex(copyBytes2(abytes2(bytes)).reverse()));
  }
  function numberToBytesBE(n, len) {
    anumber2(len);
    if (len === 0)
      throw new Error("zero output length is invalid");
    n = abignumber(n);
    const expectedLen = len * 2;
    const hex = n.toString(16);
    if (hex.length > expectedLen)
      throw new RangeError("number is too large");
    return hexToBytes(hex.padStart(expectedLen, "0"));
  }
  function numberToBytesLE(n, len) {
    return numberToBytesBE(n, len).reverse();
  }
  function copyBytes2(bytes) {
    return Uint8Array.from(abytes3(bytes));
  }
  function isPosBig(n) {
    return typeof n === "bigint" && _0n <= n;
  }
  function inRange(n, min, max) {
    return isPosBig(n) && isPosBig(min) && isPosBig(max) && min <= n && n < max;
  }
  function aInRange(title, n, min, max) {
    if (!inRange(n, min, max))
      throw new RangeError("expected valid " + title + ": " + min + " <= n < " + max + ", got " + n);
  }
  function bitLen(n) {
    if (n < _0n)
      throw new Error("expected non-negative bigint, got " + n);
    return n === _0n ? 0 : n.toString(2).length;
  }
  var bitMask = (n) => {
    anumber3(n, "n");
    return (_1n << BigInt(n)) - _1n;
  };
  function createHmacDrbg(hashLen, qByteLen, hmacFn) {
    anumber2(hashLen, "hashLen");
    anumber2(qByteLen, "qByteLen");
    if (typeof hmacFn !== "function")
      throw new TypeError("hmacFn must be a function");
    const u8n = (len) => new Uint8Array(len);
    const NULL = Uint8Array.of();
    const byte0 = Uint8Array.of(0);
    const byte1 = Uint8Array.of(1);
    const _maxDrbgIters = 1e3;
    let v = u8n(hashLen);
    let k = u8n(hashLen);
    let i = 0;
    const reset = () => {
      v.fill(1);
      k.fill(0);
      i = 0;
    };
    const h = (...msgs) => hmacFn(k, concatBytes3(v, ...msgs));
    const reseed = (seed = NULL) => {
      k = h(byte0, seed);
      v = h();
      if (seed.length === 0)
        return;
      k = h(byte1, seed);
      v = h();
    };
    const gen = () => {
      if (i++ >= _maxDrbgIters)
        throw new Error("drbg: tried max amount of iterations");
      let len = 0;
      const out = [];
      while (len < qByteLen) {
        v = h();
        const sl = v.slice();
        out.push(sl);
        len += v.length;
      }
      return concatBytes3(...out);
    };
    const genUntil = (seed, pred) => {
      reset();
      reseed(seed);
      let res = void 0;
      while ((res = pred(gen())) === void 0)
        reseed();
      reset();
      return res;
    };
    return genUntil;
  }
  function validateObject(object, fields = {}, optFields = {}, title = "object") {
    aobject(object, title);
    aobject(fields, "fields");
    aobject(optFields, "optFields");
    function checkField(fieldName, expectedType, isOpt) {
      const label = title === "object" ? `param "${String(fieldName)}"` : `"${title}.${String(fieldName)}"`;
      let val;
      if (!isOpt && expectedType === "function") {
        val = object[fieldName];
      } else {
        try {
          val = _getOwnOption(object, fieldName);
        } catch {
          throw new TypeError(`${label} is invalid: expected own property`);
        }
      }
      if (isOpt && val === void 0)
        return;
      const current = typeof val;
      if (current !== expectedType || val === null)
        throw new TypeError(`${label} is invalid: expected ${expectedType}, got ${current}`);
    }
    const iter = (f, isOpt) => Object.entries(f).forEach(([k, v]) => checkField(k, v, isOpt));
    iter(fields, false);
    iter(optFields, true);
  }

  // node_modules/@noble/curves/abstract/modular.js
  var _0n2 = /* @__PURE__ */ BigInt(0);
  var _1n2 = /* @__PURE__ */ BigInt(1);
  var _2n = /* @__PURE__ */ BigInt(2);
  var _3n = /* @__PURE__ */ BigInt(3);
  var _4n = /* @__PURE__ */ BigInt(4);
  var _5n = /* @__PURE__ */ BigInt(5);
  var _7n = /* @__PURE__ */ BigInt(7);
  var _8n = /* @__PURE__ */ BigInt(8);
  var _9n = /* @__PURE__ */ BigInt(9);
  var _15n = /* @__PURE__ */ BigInt(15);
  var _16n = /* @__PURE__ */ BigInt(16);
  var POW_WINDOWED_MIN = /* @__PURE__ */ BigInt("0x10000000000000000");
  function mod(a, b) {
    if (b <= _0n2)
      throw new Error("mod: expected positive modulus, got " + b);
    const result = a % b;
    return result >= _0n2 ? result : b + result;
  }
  function pow(num, power, modulo) {
    if (modulo <= _1n2)
      throw new Error("pow: expected modulus > 1, got " + modulo);
    if (typeof power !== "bigint")
      throw new TypeError("invalid exponent: expected bigint, got " + typeof power);
    if (power < _0n2)
      throw new Error("invalid exponent, negatives unsupported");
    if (power === _0n2)
      return _1n2;
    if (power === _1n2)
      return num;
    let d = num % modulo;
    if (d < _0n2)
      d += modulo;
    if (power < POW_WINDOWED_MIN) {
      let p2 = _1n2;
      while (power > _0n2) {
        if (power & _1n2)
          p2 = p2 * d % modulo;
        d = d * d % modulo;
        power >>= _1n2;
      }
      return p2;
    }
    const digits = [];
    while (power > _0n2) {
      digits.push(Number(power & _15n));
      power >>= _4n;
    }
    const table = new Array(16);
    table[0] = _1n2;
    table[1] = d;
    for (let i = 2; i < 16; i++)
      table[i] = table[i - 1] * d % modulo;
    let p = table[digits[digits.length - 1]];
    for (let w = digits.length - 2; w >= 0; w--) {
      p = p * p % modulo;
      p = p * p % modulo;
      p = p * p % modulo;
      p = p * p % modulo;
      const digit = digits[w];
      if (digit !== 0)
        p = p * table[digit] % modulo;
    }
    return p;
  }
  function invert(number, modulo) {
    if (number === _0n2)
      throw new Error("invert: expected non-zero number");
    if (modulo <= _1n2)
      throw new Error("invert: expected modulus > 1, got " + modulo);
    let a = mod(number, modulo);
    let b = modulo;
    let x = _0n2, u = _1n2;
    while (a !== _0n2) {
      const q = b / a;
      const r = b - a * q;
      const m = x - u * q;
      b = a, a = r, x = u, u = m;
    }
    const gcd = b;
    if (gcd !== _1n2)
      throw new Error("invert: does not exist");
    return mod(x, modulo);
  }
  function invertCt(a, prime) {
    if (prime <= _1n2)
      throw new Error("invertCt: expected prime modulus > 1, got " + prime);
    const an = mod(a, prime);
    if (an === _0n2)
      throw new Error("invertCt: expected non-zero number");
    const inverse = pow(an, prime - _2n, prime);
    if (mod(an * inverse, prime) !== _1n2)
      throw new Error("invertCt: does not exist");
    return inverse;
  }
  function assertIsSquare(Fp, root, n) {
    const F = Fp;
    if (!F.eql(F.sqr(root), n))
      throw new Error("Cannot find square root");
  }
  function aoddModulus(order, fnName) {
    if ((order & _1n2) === _0n2)
      throw new Error(fnName + ": expected odd modulus, got " + order);
  }
  function sqrt3mod4(Fp, n) {
    const F = Fp;
    const p1div4 = (F.ORDER + _1n2) / _4n;
    const root = F.pow(n, p1div4);
    assertIsSquare(F, root, n);
    return root;
  }
  function sqrt5mod8(Fp, n) {
    const F = Fp;
    const p5div8 = (F.ORDER - _5n) / _8n;
    const n2 = F.mul(n, _2n);
    const v = F.pow(n2, p5div8);
    const nv = F.mul(n, v);
    const i = F.mul(F.mul(nv, _2n), v);
    const root = F.mul(nv, F.sub(i, F.ONE));
    assertIsSquare(F, root, n);
    return root;
  }
  function sqrt9mod16(P) {
    const Fp_ = Field(P);
    const tn = tonelliShanks(P);
    const c1 = tn(Fp_, Fp_.neg(Fp_.ONE));
    const c2 = tn(Fp_, c1);
    const c3 = tn(Fp_, Fp_.neg(c1));
    const c4 = (P + _7n) / _16n;
    return ((Fp, n) => {
      const F = Fp;
      let tv1 = F.pow(n, c4);
      let tv2 = F.mul(tv1, c1);
      const tv3 = F.mul(tv1, c2);
      const tv4 = F.mul(tv1, c3);
      const e1 = F.eql(F.sqr(tv2), n);
      const e2 = F.eql(F.sqr(tv3), n);
      tv1 = F.cmov(tv1, tv2, e1);
      tv2 = F.cmov(tv4, tv3, e2);
      const e3 = F.eql(F.sqr(tv2), n);
      const root = F.cmov(tv1, tv2, e3);
      assertIsSquare(F, root, n);
      return root;
    });
  }
  function tonelliShanks(P) {
    if (P < _3n)
      throw new Error("sqrt is not defined for small field");
    aoddModulus(P, "tonelliShanks");
    let Q = P - _1n2;
    let S = 0;
    while (Q % _2n === _0n2) {
      Q /= _2n;
      S++;
    }
    let Z = _2n;
    const _Fp = Field(P);
    while (FpLegendre(_Fp, Z) === 1) {
      if (Z++ > 1e3)
        throw new Error("Cannot find square root: probably non-prime P");
    }
    if (S === 1)
      return sqrt3mod4;
    let cc = _Fp.pow(Z, Q);
    const Q1div2 = (Q + _1n2) / _2n;
    return function tonelliSlow(Fp, n) {
      const F = Fp;
      if (F.is0(n))
        return n;
      if (FpLegendre(F, n) !== 1)
        throw new Error("Cannot find square root");
      let M = S;
      let c = F.mul(F.ONE, cc);
      let t = F.pow(n, Q);
      let R = F.pow(n, Q1div2);
      while (!F.eql(t, F.ONE)) {
        if (F.is0(t))
          throw new Error("Cannot find square root: probably non-prime P");
        let i = 1;
        let t_tmp = F.sqr(t);
        while (!F.eql(t_tmp, F.ONE)) {
          i++;
          t_tmp = F.sqr(t_tmp);
          if (i === M)
            throw new Error("Cannot find square root");
        }
        const exponent = _1n2 << BigInt(M - i - 1);
        const b = F.pow(c, exponent);
        M = i;
        c = F.sqr(b);
        t = F.mul(t, c);
        R = F.mul(R, b);
      }
      return R;
    };
  }
  function FpSqrt(P) {
    aoddModulus(P, "Fp.sqrt");
    if (P % _4n === _3n)
      return sqrt3mod4;
    if (P % _8n === _5n)
      return sqrt5mod8;
    if (P % _16n === _9n)
      return sqrt9mod16(P);
    return tonelliShanks(P);
  }
  var FIELD_FIELDS = [
    "create",
    "isValid",
    "is0",
    "neg",
    "inv",
    "sqrt",
    "sqr",
    "eql",
    "add",
    "sub",
    "mul",
    "pow",
    "div",
    "addN",
    "subN",
    "mulN",
    "sqrN"
  ];
  function validateField(field) {
    aobject(field, "field");
    if (typeof field.ORDER !== "bigint")
      throw new TypeError('param "ORDER" is invalid: expected bigint, got ' + typeof field.ORDER);
    asafenumber(field.BYTES, "BYTES");
    asafenumber(field.BITS, "BITS");
    for (const name of FIELD_FIELDS)
      afunction(field[name], "field." + name);
    if (field.BYTES < 1 || field.BITS < 1)
      throw new Error("invalid field: expected BYTES/BITS > 0");
    if (field.ORDER <= _1n2)
      throw new Error("invalid field: expected ORDER > 1, got " + field.ORDER);
    return field;
  }
  function FpInvertBatch(Fp, nums, passZero = false) {
    validateField(Fp);
    aarray(nums, "nums");
    abool3(passZero, "passZero");
    const F = Fp;
    const inverted = new Array(nums.length).fill(passZero ? F.ZERO : void 0);
    const multipliedAcc = nums.reduce((acc, num, i) => {
      if (F.is0(num))
        return acc;
      inverted[i] = acc;
      return F.mul(acc, num);
    }, F.ONE);
    const invertedAcc = F.inv(multipliedAcc);
    nums.reduceRight((acc, num, i) => {
      if (F.is0(num))
        return acc;
      inverted[i] = F.mul(acc, inverted[i]);
      return F.mul(acc, num);
    }, invertedAcc);
    return inverted;
  }
  function FpLegendre(Fp, n) {
    validateField(Fp);
    const F = Fp;
    aoddModulus(F.ORDER, "FpLegendre");
    const p1mod2 = (F.ORDER - _1n2) / _2n;
    const powered = F.pow(n, p1mod2);
    const yes = F.eql(powered, F.ONE);
    const zero = F.eql(powered, F.ZERO);
    const no = F.eql(powered, F.neg(F.ONE));
    if (!yes && !zero && !no)
      throw new Error("invalid Legendre symbol result");
    return yes ? 1 : zero ? 0 : -1;
  }
  function nLength(n, nBitLength) {
    if (nBitLength !== void 0)
      anumber3(nBitLength);
    if (n <= _0n2)
      throw new Error("invalid n length: expected positive n, got " + n);
    if (nBitLength !== void 0 && nBitLength < 1)
      throw new Error("invalid n length: expected positive bit length, got " + nBitLength);
    const bits = bitLen(n);
    if (nBitLength !== void 0 && nBitLength < bits)
      throw new Error(`invalid n length: expected nBitLength (${nBitLength}) >= bitLen(n) (${bits})`);
    const _nBitLength = nBitLength !== void 0 ? nBitLength : bits;
    const nByteLength = Math.ceil(_nBitLength / 8);
    return { nBitLength: _nBitLength, nByteLength };
  }
  var FIELD_SQRT = /* @__PURE__ */ new WeakMap();
  var _Field = class {
    constructor(ORDER, opts = {}) {
      __publicField(this, "ORDER");
      __publicField(this, "BITS");
      __publicField(this, "BYTES");
      __publicField(this, "isLE");
      __publicField(this, "ZERO", _0n2);
      __publicField(this, "ONE", _1n2);
      __publicField(this, "_lengths");
      __publicField(this, "_mod");
      if (ORDER <= _1n2)
        throw new Error("invalid field: expected ORDER > 1, got " + ORDER);
      let _nbitLength = void 0;
      this.isLE = false;
      validateObject(opts, {}, {
        BITS: "number",
        sqrt: "function",
        isLE: "boolean",
        allowedLengths: "object",
        modFromBytes: "boolean"
      });
      const BITS = _getOwnOption(opts, "BITS");
      const sqrt = _getOwnOption(opts, "sqrt");
      const isLE2 = _getOwnOption(opts, "isLE");
      const allowedLengths = _getOwnOption(opts, "allowedLengths");
      const modFromBytes = _getOwnOption(opts, "modFromBytes");
      if (typeof BITS === "number")
        _nbitLength = BITS;
      if (typeof sqrt === "function")
        Object.defineProperty(this, "sqrt", { value: sqrt, enumerable: true });
      if (typeof isLE2 === "boolean")
        this.isLE = isLE2;
      if (allowedLengths)
        this._lengths = Object.freeze(allowedLengths.slice());
      if (typeof modFromBytes === "boolean")
        this._mod = modFromBytes;
      const { nBitLength, nByteLength } = nLength(ORDER, _nbitLength);
      if (nByteLength > 2048)
        throw new Error("invalid field: expected ORDER of <= 2048 bytes");
      this.ORDER = ORDER;
      this.BITS = nBitLength;
      this.BYTES = nByteLength;
      Object.freeze(this);
    }
    create(num) {
      return mod(num, this.ORDER);
    }
    isValid(num) {
      if (typeof num !== "bigint")
        throw new TypeError("invalid field element: expected bigint, got " + typeof num);
      return _0n2 <= num && num < this.ORDER;
    }
    is0(num) {
      return num === _0n2;
    }
    // is valid and invertible
    isValidNot0(num) {
      return !this.is0(num) && this.isValid(num);
    }
    isOdd(num) {
      return (num & _1n2) === _1n2;
    }
    neg(num) {
      return mod(-num, this.ORDER);
    }
    eql(lhs, rhs) {
      return lhs === rhs;
    }
    sqr(num) {
      return mod(num * num, this.ORDER);
    }
    add(lhs, rhs) {
      return mod(lhs + rhs, this.ORDER);
    }
    sub(lhs, rhs) {
      return mod(lhs - rhs, this.ORDER);
    }
    mul(lhs, rhs) {
      return mod(lhs * rhs, this.ORDER);
    }
    pow(num, power) {
      return pow(num, power, this.ORDER);
    }
    div(lhs, rhs) {
      return mod(lhs * invert(rhs, this.ORDER), this.ORDER);
    }
    // Same as above, but doesn't normalize
    sqrN(num) {
      return num * num;
    }
    addN(lhs, rhs) {
      return lhs + rhs;
    }
    subN(lhs, rhs) {
      return lhs - rhs;
    }
    mulN(lhs, rhs) {
      return lhs * rhs;
    }
    inv(num) {
      return invert(num, this.ORDER);
    }
    sqrt(num) {
      let sqrt = FIELD_SQRT.get(this);
      if (!sqrt)
        FIELD_SQRT.set(this, sqrt = FpSqrt(this.ORDER));
      return sqrt(this, num);
    }
    toBytes(num) {
      return this.isLE ? numberToBytesLE(num, this.BYTES) : numberToBytesBE(num, this.BYTES);
    }
    fromBytes(bytes, skipValidation = false) {
      abytes3(bytes);
      abool3(skipValidation, "skipValidation");
      const { _lengths: allowedLengths, BYTES, isLE: isLE2, ORDER, _mod: modFromBytes } = this;
      if (allowedLengths) {
        if (bytes.length < 1 || !allowedLengths.includes(bytes.length) || bytes.length > BYTES) {
          throw new Error("Field.fromBytes: expected " + allowedLengths + " bytes, got " + bytes.length);
        }
        const padded = new Uint8Array(BYTES);
        padded.set(bytes, isLE2 ? 0 : padded.length - bytes.length);
        bytes = padded;
      }
      if (bytes.length !== BYTES)
        throw new Error("Field.fromBytes: expected " + BYTES + " bytes, got " + bytes.length);
      let scalar = isLE2 ? bytesToNumberLE(bytes) : bytesToNumberBE(bytes);
      if (modFromBytes)
        scalar = mod(scalar, ORDER);
      if (!skipValidation) {
        if (!this.isValid(scalar))
          throw new Error("invalid field element: outside of range 0..ORDER");
      }
      return scalar;
    }
    // TODO: we don't need it here, move out to separate fn
    invertBatch(lst) {
      return FpInvertBatch(this, lst, true);
    }
    // We can't move this out because Fp6, Fp12 implement it
    // and it's unclear what to return in there.
    cmov(a, b, condition) {
      abool3(condition, "condition");
      return condition ? b : a;
    }
  };
  function Field(ORDER, opts = {}) {
    Object.freeze(_Field.prototype);
    return new _Field(ORDER, opts);
  }
  function getFieldBytesLength(fieldOrder) {
    if (typeof fieldOrder !== "bigint")
      throw new Error("field order must be bigint");
    if (fieldOrder <= _1n2)
      throw new Error("field order must be greater than 1");
    const bitLength = bitLen(fieldOrder - _1n2);
    return Math.ceil(bitLength / 8);
  }
  function getMinHashLength(fieldOrder) {
    const length = getFieldBytesLength(fieldOrder);
    return length + Math.ceil(length / 2);
  }
  function mapHashToField(key, fieldOrder, isLE2 = false) {
    abytes3(key);
    abool3(isLE2, "isLE");
    const len = key.length;
    const fieldLen = getFieldBytesLength(fieldOrder);
    const minLen = Math.max(getMinHashLength(fieldOrder), 16);
    if (len < minLen || len > 1024)
      throw new Error("expected " + minLen + "-1024 bytes of input, got " + len);
    const num = isLE2 ? bytesToNumberLE(key) : bytesToNumberBE(key);
    const reduced = mod(num, fieldOrder - _1n2) + _1n2;
    return isLE2 ? numberToBytesLE(reduced, fieldLen) : numberToBytesBE(reduced, fieldLen);
  }

  // node_modules/@noble/curves/abstract/curve.js
  var _0n3 = /* @__PURE__ */ BigInt(0);
  var _1n3 = /* @__PURE__ */ BigInt(1);
  var _4n2 = /* @__PURE__ */ BigInt(4);
  var BLIND_BYTES = 16;
  var BLIND_BITS = 128;
  var FW_WINDOW = 5;
  var TABLE_BYTES_MAX = /* @__PURE__ */ (() => 2 ** 31)();
  function validatePointCons(Point) {
    const pc = Point;
    if (typeof pc !== "function")
      throw new TypeError('"Point" expected constructor, got type=' + typeof Point);
    afunction(pc.fromAffine, "Point.fromAffine");
    afunction(pc.fromBytes, "Point.fromBytes");
    afunction(pc.fromHex, "Point.fromHex");
    aobject(pc.BASE, "Point.BASE");
    aobject(pc.ZERO, "Point.ZERO");
    validateField(pc.Fp);
    validateField(pc.Fn);
  }
  function normalizeZ(c, points) {
    validatePointCons(c);
    validateMSMPoints(points, c);
    const invertedZs = FpInvertBatch(c.Fp, points.map((p) => p.Z));
    return points.map((p, i) => c.fromAffine(p.toAffine(invertedZs[i])));
  }
  function validateW(W, bits, min = 1) {
    anumber3(W, "windowSize");
    if (W < min || W > bits)
      throw new RangeError("invalid window size, expected [" + min + ".." + bits + "], got W=" + W);
  }
  function validateTableBytes(numPoints, fpBytes) {
    const bytes = numPoints * (4 * fpBytes + 128);
    if (bytes > TABLE_BYTES_MAX)
      throw new RangeError("invalid window size: table would need ~" + Math.ceil(bytes / 2 ** 20) + " MiB, max " + TABLE_BYTES_MAX / 2 ** 20 + " MiB");
  }
  function probeRandomBytes(randomBytes4, length) {
    if (randomBytes4 === void 0)
      return void 0;
    afunction(randomBytes4, "randomBytes");
    try {
      const probe = randomBytes4(length);
      if (!isBytes3(probe) || probe.length !== length)
        return void 0;
    } catch {
      return void 0;
    }
    return randomBytes4;
  }
  function validateMSMPoints(points, c) {
    aarray(points, "points");
    points.forEach((p, i) => {
      if (!(p instanceof c))
        throw new Error("invalid point at index " + i);
    });
  }
  function validateMSMScalars(scalars, field, maxScalar) {
    if (!Array.isArray(scalars))
      throw new Error("array of scalars expected");
    scalars.forEach((s, i) => {
      const ok = maxScalar === void 0 ? field.isValid(s) : isPosBig(s) && s < maxScalar;
      if (!ok)
        throw new Error("invalid scalar at index " + i);
    });
  }
  var pointWindowSizes = /* @__PURE__ */ new WeakMap();
  function getWindowSize(P) {
    return pointWindowSizes.get(P) || 1;
  }
  function oddMultiples(p, size) {
    const dbl = p.double();
    const t = [p];
    for (let j = 1; j < size; j++)
      t.push(t[j - 1].add(dbl));
    return t;
  }
  function wnafDigits(n, W) {
    const size = 2 ** W;
    const half = size / 2;
    const mask = BigInt(size - 1);
    const d = [];
    while (n > _0n3) {
      let w = 0;
      if (n & _1n3) {
        w = Number(n & mask);
        if (w >= half)
          w -= size;
        n -= BigInt(w);
      }
      d.push(w);
      n >>= _1n3;
    }
    return d;
  }
  function signedWindowDigits(n, W, windows) {
    const size = 2 ** W;
    const half = size / 2;
    const mask = BigInt(size - 1);
    const shiftBy = BigInt(W);
    const d = [];
    for (let w = 0; w < windows; w++) {
      let v = Number(n & mask);
      n >>= shiftBy;
      if (v > half) {
        v -= size;
        n += _1n3;
      }
      d.push(v);
    }
    if (n !== _0n3)
      throw new Error("invalid wnaf");
    return d;
  }
  function wnafWalk(zero, tables, digits) {
    let max = 0;
    for (const d of digits)
      max = Math.max(max, d.length);
    let acc = zero;
    for (let bit = max - 1; bit >= 0; bit--) {
      if (bit !== max - 1)
        acc = acc.double();
      for (let i = 0; i < digits.length; i++) {
        const w = digits[i][bit];
        if (w) {
          const item = tables[i][Math.abs(w) - 1 >> 1];
          acc = acc.add(w < 0 ? item.negate() : item);
        }
      }
    }
    return acc;
  }
  var ScalarMultiplier = class {
    // Parametrized with a given Point class (not individual point)
    constructor(Point, randomBytes4) {
      __publicField(this, "Point");
      __publicField(this, "BASE");
      __publicField(this, "ZERO");
      __publicField(this, "randomBytes");
      __publicField(this, "wnafPrecomputes", /* @__PURE__ */ new WeakMap());
      __publicField(this, "baseCanBeBlinded");
      __publicField(this, "bits");
      validatePointCons(Point);
      this.randomBytes = probeRandomBytes(randomBytes4, BLIND_BYTES);
      this.Point = Point;
      this.BASE = Point.BASE;
      this.ZERO = Point.ZERO;
      this.bits = Point.Fn.BITS;
    }
    /**
     * Creates a signed fixed-window wNAF precomputation table: for every window w, the
     * multiples `[1..2^(W−1)]⋅2^(w⋅W)⋅P`, flattened. All doublings are baked into the table,
     * so cached multiplication is additions-only. `windows = ceil(bits/W) + 1`: the extra
     * window absorbs the final carry of signed-digit recoding.
     * For a 256-bit curve and W=6, the table is 44⋅32 = 1408 points.
     * @param point - Point instance
     * @param W - window size
     * @param bits - scalar bitlength the table must cover
     */
    buildWnafTable(point, W, bits) {
      const windows = Math.ceil(bits / W) + 1;
      const half = 2 ** (W - 1);
      const comp = [];
      let base = point;
      for (let w = 0; w < windows; w++) {
        let acc = base;
        for (let i = 0; i < half; i++) {
          comp.push(acc);
          acc = acc.add(base);
        }
        base = comp[comp.length - 1].double();
      }
      return { W, bits, windows, comp };
    }
    /**
     * Implements ec multiplication using precomputed signed fixed-window wNAF tables.
     * Constant-time: fixed window count with one table addition per window — zero digits feed
     * the fake accumulator — and no doublings; the lookup scans the whole window slice.
     * Scalar bounds are validated by the public entry points ({@link ScalarMultiplier.mulCT},
     * {@link ScalarMultiplier.mulCTBlinded}, {@link ScalarMultiplier.mulUnsafe});
     * signedWindowDigits throws if `n` exceeds the table.
     * @returns real and fake (for const-time) points
     */
    wnafCachedCT(precomputes, n) {
      const { W, windows, comp } = precomputes;
      const half = 2 ** (W - 1);
      const digits = signedWindowDigits(n, W, windows);
      let p = this.ZERO;
      let f = this.BASE;
      for (let w = 0; w < windows; w++) {
        const digit = digits[w];
        const start = w * half;
        const idx = Math.abs(digit) - 1;
        let sel = comp[start];
        for (let i = 1; i < half; i++)
          sel = i === idx ? comp[start + i] : sel;
        const neg = sel.negate();
        if (digit === 0)
          f = f.add(comp[start]);
        else
          p = p.add(digit < 0 ? neg : sel);
      }
      return { p, f };
    }
    // Cache key is point identity plus (W, bits); at most two entries exist per point (public-width
    // `Fn.BITS` and blinded `Fn.BITS + BLIND_BITS`). Callers must not reuse the same point with
    // incompatible `transform(...)` layouts and expect a separate cache entry.
    getWnafPrecomputes(W, point, bits, transform) {
      let entries = this.wnafPrecomputes.get(point);
      let comp = entries?.find((entry) => entry.W === W && entry.bits === bits);
      if (!comp) {
        comp = this.buildWnafTable(point, W, bits);
        if (typeof transform === "function")
          comp = { ...comp, comp: transform(comp.comp) };
        if (!entries) {
          entries = [];
          this.wnafPrecomputes.set(point, entries);
        }
        entries.push(comp);
      }
      return comp;
    }
    assertPoint(point) {
      if (!(point instanceof this.Point))
        throw new TypeError('"point" expected Point instance, got type=' + typeof point);
    }
    // Shared prologue of the constant-time entry points. Rejects scalar 0: in key/signature-style
    // callers a zero scalar means broken upstream plumbing, and concrete Points already reject it.
    // Uses inRange instead of Fn.isValidNot0: validateField() only certifies the arithmetic subset.
    validateMulInput(point, scalar) {
      this.assertPoint(point);
      if (!inRange(scalar, _1n3, this.Point.Fn.ORDER))
        throw new Error("invalid scalar");
    }
    // Constant-time dispatch shared by mulCT / mulCTBlinded. Un-precomputed points (W===1, e.g.
    // ECDH peer keys) skip building a throwaway cached table in favor of a small fixed-window
    // multiply. `n` must be < 2^bits.
    runCT(point, n, bits, transform) {
      const W = getWindowSize(point);
      if (W === 1)
        return this.fixedWindowCT(point, n, bits);
      return this.wnafCachedCT(this.getWnafPrecomputes(W, point, bits, transform), n);
    }
    mulCT(point, scalar, transform) {
      this.validateMulInput(point, scalar);
      return this.runCT(point, scalar, this.bits, transform);
    }
    mulCTBlinded(point, scalar, transform) {
      this.validateMulInput(point, scalar);
      if (this.randomBytes === void 0)
        throw new Error("randomBytes is required for scalar blinding");
      const bits = this.Point.Fn.BITS + BLIND_BITS;
      const blind = this.randomBytes(BLIND_BYTES);
      if (!isBytes3(blind) || blind.length !== BLIND_BYTES)
        throw new Error("randomBytes returned invalid byte array");
      blind[0] = blind[0] & 63 | 128;
      const n = scalar + bytesToNumberBE(blind) * this.Point.Fn.ORDER;
      return this.runCT(point, n, bits, transform);
    }
    /**
     * Constant-time multiplication `n*point` for an un-precomputed point, via a small fixed window.
     * A cached wNAF table only pays off when reused; a flat 2^FW_WINDOW table (`size-1` adds) is
     * far cheaper to build for a single use. The point-operation sequence is independent of `n`:
     * build the table, then per window exactly FW_WINDOW doublings, a data-oblivious scan over
     * every table entry, and one addition (adds the identity when the window digit is 0 — never
     * skipped).
     *
     * `n` must be `< 2^bits`. Assumes complete addition (adding the identity costs the same as any
     * add), which holds for the Weierstrass/Edwards point types used here. The table is left in
     * projective form (no normalizeZ): normalizing this small a table costs more than the
     * mixed-add savings it would buy for a single multiply.
     * @returns real point `p`; `f` duplicates it only to match {@link wnafCachedCT}'s return shape
     * (this path needs no fake accumulator — its op-count is already scalar-independent).
     */
    fixedWindowCT(point, n, bits) {
      const W = FW_WINDOW;
      const size = 1 << W;
      const mask = bitMask(W);
      const table = new Array(size);
      table[0] = this.ZERO;
      for (let i = 1; i < size; i++)
        table[i] = table[i - 1].add(point);
      const windows = Math.ceil(bits / W);
      let acc = this.ZERO;
      for (let window = windows - 1; window >= 0; window--) {
        if (window !== windows - 1)
          for (let d = 0; d < W; d++)
            acc = acc.double();
        const digit = Number(n >> BigInt(window * W) & mask);
        let sel = table[0];
        for (let i = 1; i < size; i++)
          sel = i === digit ? table[i] : sel;
        acc = acc.add(sel);
      }
      return { p: acc, f: acc };
    }
    shouldBlind(point, cofactor) {
      if (this.randomBytes === void 0)
        return false;
      if (cofactor === _1n3)
        return true;
      if (point !== this.BASE)
        return false;
      if (this.baseCanBeBlinded === void 0)
        this.baseCanBeBlinded = this.mulUnsafe(this.BASE, this.Point.Fn.ORDER).is0();
      return this.baseCanBeBlinded;
    }
    mulSecret(point, scalar, cofactor, transform) {
      return this.shouldBlind(point, cofactor) ? this.mulCTBlinded(point, scalar, transform) : this.mulCT(point, scalar, transform);
    }
    mulUnsafe(point, scalar, transform) {
      this.assertPoint(point);
      if (!isPosBig(scalar))
        throw new Error("invalid scalar");
      const W = getWindowSize(point);
      if (W === 1 || scalar >= this.Point.Fn.ORDER)
        return mulAddUnsafe(this.Point, [point], [scalar], true);
      const precomputes = this.getWnafPrecomputes(W, point, this.bits, transform);
      return this.wnafCachedCT(precomputes, scalar).p;
    }
    // Remembers the window size used for precomputed wNAF multiplication of the given point
    // and drops any previously built tables. Usually only the base point is precomputed.
    // W=1 resets the point to the un-precomputed (table-less) paths.
    // W is additionally capped so tables stay under ~2 GiB ({@link TABLE_BYTES_MAX}).
    setWindowSize(point, W) {
      this.assertPoint(point);
      validateW(W, this.bits);
      const windows = Math.ceil((this.bits + BLIND_BITS) / W) + 1;
      validateTableBytes(windows * 2 ** (W - 1), this.Point.Fp.BYTES);
      pointWindowSizes.set(point, W);
      this.wnafPrecomputes.delete(point);
    }
    // True when a window size is set: tables themselves are built lazily on first multiply.
    hasWindowSize(point) {
      return getWindowSize(point) !== 1;
    }
  };
  function mulAddUnsafe(c, points, scalars, allowOversized = false) {
    validatePointCons(c);
    validateMSMPoints(points, c);
    abool3(allowOversized, "allowOversized");
    validateMSMScalars(scalars, c.Fn, allowOversized ? c.Fn.ORDER ** _4n2 : void 0);
    if (points.length !== scalars.length)
      throw new Error("arrays of points and scalars must have equal length");
    const tables = points.map((p) => oddMultiples(p, 4));
    const digits = scalars.map((n) => wnafDigits(n, 4));
    return wnafWalk(c.ZERO, tables, digits);
  }
  function createField(order, field, isLE2) {
    if (field) {
      if (field.ORDER !== order)
        throw new Error("Field.ORDER must match order: Fp == p, Fn == n");
      validateField(field);
      return field;
    } else {
      return Field(order, { isLE: isLE2 });
    }
  }
  function createCurveFields(type, CURVE, curveOpts = {}, FpFnLE) {
    if (type !== "weierstrass" && type !== "edwards")
      throw new Error('expected curve type "weierstrass" or "edwards"');
    if (FpFnLE === void 0)
      FpFnLE = type === "edwards";
    if (!CURVE || typeof CURVE !== "object")
      throw new Error(`expected valid ${type} CURVE object`);
    validateObject(curveOpts);
    const _b = type === "weierstrass" ? "b" : "d";
    const own = {};
    for (const p of ["p", "n", "h", "Gx", "Gy", "a", _b]) {
      const val = _getOwnOption(CURVE, p);
      if (val !== void 0)
        own[p] = val;
    }
    for (const p of ["p", "n", "h"]) {
      const val = own[p];
      if (!(isPosBig(val) && val !== _0n3))
        throw new Error(`CURVE.${p} must be positive bigint`);
    }
    const Fp = createField(own.p, _getOwnOption(curveOpts, "Fp"), FpFnLE);
    const Fn = createField(own.n, _getOwnOption(curveOpts, "Fn"), FpFnLE);
    for (const p of ["Gx", "Gy", "a", _b]) {
      if (!Fp.isValid(own[p]))
        throw new Error(`CURVE.${p} must be valid field element of CURVE.Fp`);
    }
    CURVE = Object.freeze({ ...CURVE, ...own });
    return { CURVE, Fp, Fn };
  }
  function createKeygen(randomSecretKey, getPublicKey) {
    return function keygen(seed) {
      const secretKey = randomSecretKey(seed);
      return { secretKey, publicKey: getPublicKey(secretKey) };
    };
  }

  // node_modules/@noble/curves/abstract/der.js
  var _0n4 = /* @__PURE__ */ BigInt(0);
  var DERErr = class extends Error {
    constructor(m = "") {
      super(m);
    }
  };
  var _DER = {
    // asn.1 DER encoding utils
    Err: DERErr,
    // Basic building block is TLV (Tag-Length-Value)
    _tlv: {
      encode: (tag, data) => {
        const { Err: E } = _DER;
        asafenumber(tag, "tag");
        if (tag < 0 || tag > 255)
          throw new E("tlv.encode: wrong tag");
        astring(data, "data");
        if (data.length & 1)
          throw new E("tlv.encode: unpadded data");
        const dataLen = data.length / 2;
        const len = numberToHexUnpadded(dataLen);
        if (len.length / 2 & 128)
          throw new E("tlv.encode: long form length too big");
        const lenLen = dataLen > 127 ? numberToHexUnpadded(len.length / 2 | 128) : "";
        const t = numberToHexUnpadded(tag);
        return t + lenLen + len + data;
      },
      // v - value, l - left bytes (unparsed)
      decode(tag, data) {
        const { Err: E } = _DER;
        data = abytes3(data, void 0, "DER data");
        let pos = 0;
        if (tag < 0 || tag > 255)
          throw new E("tlv.decode: wrong tag");
        if (data.length < 2 || data[pos++] !== tag)
          throw new E("tlv.decode: wrong tlv");
        const first = data[pos++];
        const isLong = !!(first & 128);
        let length = 0;
        if (!isLong)
          length = first;
        else {
          const lenLen = first & 127;
          if (!lenLen)
            throw new E("tlv.decode(long): indefinite length not supported");
          if (lenLen > 4)
            throw new E("tlv.decode(long): byte length is too big");
          const lengthBytes = data.subarray(pos, pos + lenLen);
          if (lengthBytes.length !== lenLen)
            throw new E("tlv.decode: length bytes not complete");
          if (lengthBytes[0] === 0)
            throw new E("tlv.decode(long): zero leftmost byte");
          for (const b of lengthBytes)
            length = length << 8 | b;
          pos += lenLen;
          if (length < 128)
            throw new E("tlv.decode(long): not minimal encoding");
        }
        const v = data.subarray(pos, pos + length);
        if (v.length !== length)
          throw new E("tlv.decode: wrong value length");
        return { v, l: data.subarray(pos + length) };
      }
    },
    // https://crypto.stackexchange.com/a/57734 Leftmost bit of first byte is 'negative' flag,
    // since we always use positive integers here. It must always be empty:
    // - add zero byte if exists
    // - if next byte doesn't have a flag, leading zero is not allowed (minimal encoding)
    _int: {
      encode(num) {
        const { Err: E } = _DER;
        abignumber(num);
        if (num < _0n4)
          throw new E("integer: negative integers are not allowed");
        let hex = numberToHexUnpadded(num);
        if (Number.parseInt(hex[0], 16) & 8)
          hex = "00" + hex;
        if (hex.length & 1)
          throw new E("unexpected DER parsing assertion: unpadded hex");
        return hex;
      },
      decode(data) {
        const { Err: E } = _DER;
        if (data.length < 1)
          throw new E("invalid signature integer: empty");
        if (data[0] & 128)
          throw new E("invalid signature integer: negative");
        if (data.length > 1 && data[0] === 0 && !(data[1] & 128))
          throw new E("invalid signature integer: unnecessary leading zero");
        return bytesToNumberBE(data);
      }
    },
    toSig(bytes, maxScalarBytes) {
      const { Err: E, _int: int, _tlv: tlv } = _DER;
      if (maxScalarBytes !== void 0) {
        anumber3(maxScalarBytes, "maxScalarBytes");
        if (maxScalarBytes < 1)
          throw new E("invalid signature: maxScalarBytes must be positive");
      }
      const data = abytes3(bytes, void 0, "signature");
      const { v: seqBytes, l: seqLeftBytes } = tlv.decode(48, data);
      if (seqLeftBytes.length)
        throw new E("invalid signature: left bytes after parsing");
      const { v: rBytes, l: rLeftBytes } = tlv.decode(2, seqBytes);
      const { v: sBytes, l: sLeftBytes } = tlv.decode(2, rLeftBytes);
      if (sLeftBytes.length)
        throw new E("invalid signature: left bytes after parsing");
      if (maxScalarBytes !== void 0 && (rBytes.length > maxScalarBytes || sBytes.length > maxScalarBytes))
        throw new E("invalid signature: integer too large");
      return { r: int.decode(rBytes), s: int.decode(sBytes) };
    },
    hexFromSig(sig) {
      const { _tlv: tlv, _int: int } = _DER;
      validateObject(sig, { r: "bigint", s: "bigint" }, {}, "sig");
      const rs = tlv.encode(2, int.encode(sig.r));
      const ss = tlv.encode(2, int.encode(sig.s));
      const seq = rs + ss;
      return tlv.encode(48, seq);
    }
  };
  var DER = /* @__PURE__ */ (() => {
    Object.freeze(_DER._tlv);
    Object.freeze(_DER._int);
    return Object.freeze(_DER);
  })();

  // node_modules/@noble/curves/abstract/weierstrass.js
  var divNearest = (num, den) => (num + (num >= 0 ? den : -den) / _2n2) / den;
  function _splitEndoScalar(k, basis, n) {
    aInRange("scalar", k, _0n5, n);
    const [[a1, b1], [a2, b2]] = basis;
    const c1 = divNearest(b2 * k, n);
    const c2 = divNearest(-b1 * k, n);
    let k1 = k - c1 * a1 - c2 * a2;
    let k2 = -c1 * b1 - c2 * b2;
    const k1neg = k1 < _0n5;
    const k2neg = k2 < _0n5;
    if (k1neg)
      k1 = -k1;
    if (k2neg)
      k2 = -k2;
    const MAX_NUM = bitMask(Math.ceil(bitLen(n) / 2)) + _1n4;
    if (k1 < _0n5 || k1 >= MAX_NUM || k2 < _0n5 || k2 >= MAX_NUM) {
      throw new Error("splitScalar (endomorphism): failed for k");
    }
    return { k1neg, k1, k2neg, k2 };
  }
  function validateSigFormat(format) {
    if (typeof format !== "string")
      throw new TypeError("Signature format must be a string, got type=" + typeof format);
    if (!["compact", "recovered", "der"].includes(format))
      throw new RangeError('Signature format must be "compact", "recovered", or "der"');
    return format;
  }
  function validateSigOpts(opts, def) {
    validateObject(opts);
    const optsn = {};
    for (let optName of Object.keys(def)) {
      const value = _getOwnOption(opts, optName);
      optsn[optName] = value === void 0 ? def[optName] : value;
    }
    abool3(optsn.lowS, "lowS");
    abool3(optsn.prehash, "prehash");
    if (optsn.format !== void 0)
      validateSigFormat(optsn.format);
    return optsn;
  }
  var _0n5 = /* @__PURE__ */ BigInt(0);
  var _1n4 = /* @__PURE__ */ BigInt(1);
  var _2n2 = /* @__PURE__ */ BigInt(2);
  var _3n2 = /* @__PURE__ */ BigInt(3);
  var _4n3 = /* @__PURE__ */ BigInt(4);
  function weierstrass(params, extraOpts = {}) {
    const validated = createCurveFields("weierstrass", params, extraOpts);
    const Fp = validated.Fp;
    const Fn = validated.Fn;
    let CURVE = validated.CURVE;
    const { h: cofactor, n: CURVE_ORDER } = CURVE;
    validateObject(extraOpts, {}, {
      allowInfinityPoint: "boolean",
      clearCofactor: "function",
      isTorsionFree: "function",
      fromBytes: "function",
      toBytes: "function",
      endo: "object",
      randomBytes: "function"
    });
    const endoOpts = _getOwnOption(extraOpts, "endo");
    const allowInfinityPoint = _getOwnOption(extraOpts, "allowInfinityPoint");
    const clearCofactor = _getOwnOption(extraOpts, "clearCofactor");
    const isTorsionFree = _getOwnOption(extraOpts, "isTorsionFree");
    const fromBytes = _getOwnOption(extraOpts, "fromBytes");
    const toBytes = _getOwnOption(extraOpts, "toBytes");
    const randomBytes4 = _getOwnOption(extraOpts, "randomBytes") ?? randomBytes3;
    let endo;
    if (endoOpts) {
      const beta = _getOwnOption(endoOpts, "beta");
      const basises = _getOwnOption(endoOpts, "basises");
      if (!Fp.is0(CURVE.a) || typeof beta !== "bigint" || !Array.isArray(basises)) {
        throw new Error('invalid endo: expected "beta": bigint and "basises": array');
      }
      endo = { beta, basises: basises.map((basis) => [...basis]) };
    }
    const lengths = getWLengths(Fp, Fn);
    function assertCompressionIsSupported() {
      if (!Fp.isOdd)
        throw new Error("compression is not supported: Field does not have .isOdd()");
    }
    function pointToBytes(_c, point, isCompressed) {
      if (point.is0()) {
        if (!allowInfinityPoint)
          throw new RangeError("bad point: ZERO");
        return Uint8Array.of(0);
      }
      const { x, y } = point.toAffine();
      const bx = Fp.toBytes(x);
      abool3(isCompressed, "isCompressed");
      if (isCompressed) {
        assertCompressionIsSupported();
        const hasEvenY = !Fp.isOdd(y);
        return concatBytes3(pprefix(hasEvenY), bx);
      } else {
        return concatBytes3(Uint8Array.of(4), bx, Fp.toBytes(y));
      }
    }
    function pointFromBytes(bytes) {
      abytes3(bytes, void 0, "Point");
      const { publicKey: comp, publicKeyUncompressed: uncomp } = lengths;
      const length = bytes.length;
      const head = bytes[0];
      const tail = bytes.subarray(1);
      if (allowInfinityPoint && length === 1 && head === 0)
        return { x: Fp.ZERO, y: Fp.ZERO };
      if (length === comp && (head === 2 || head === 3)) {
        const x = Fp.fromBytes(tail);
        if (!Fp.isValid(x))
          throw new RangeError("bad point: is not on curve, wrong x");
        const y2 = weierstrassEquation(x);
        let y;
        try {
          y = Fp.sqrt(y2);
        } catch (sqrtError) {
          const err = sqrtError instanceof Error ? ": " + sqrtError.message : "";
          throw new RangeError("bad point: is not on curve, sqrt error" + err);
        }
        if (Fp.is0(y))
          throw new RangeError("bad point: y=0");
        assertCompressionIsSupported();
        const evenY = Fp.isOdd(y);
        const evenH = (head & 1) === 1;
        if (evenH !== evenY)
          y = Fp.neg(y);
        return { x, y };
      } else if (length === uncomp && head === 4) {
        const L = Fp.BYTES;
        const x = Fp.fromBytes(tail.subarray(0, L));
        const y = Fp.fromBytes(tail.subarray(L, L * 2));
        if (!isValidXY(x, y))
          throw new RangeError("bad point: is not on curve");
        if (Fp.is0(y))
          throw new RangeError("bad point: y=0");
        return { x, y };
      } else {
        throw new RangeError(`bad point: got length ${length}, expected compressed=${comp} or uncompressed=${uncomp}`);
      }
    }
    const encodePoint = toBytes === void 0 ? pointToBytes : toBytes;
    const decodePoint = fromBytes === void 0 ? pointFromBytes : fromBytes;
    const b3 = Fp.mul(CURVE.b, _3n2);
    const mulA = Fp.is0(CURVE.a) ? (_) => Fp.ZERO : (x) => Fp.mul(CURVE.a, x);
    const isAm3 = Fp.eql(CURVE.a, Fp.neg(Fp.mul(Fp.ONE, _3n2)));
    const B = CURVE.b;
    function weierstrassEquation(x) {
      const x2 = Fp.sqr(x);
      const x3 = Fp.mul(x2, x);
      return Fp.add(Fp.add(x3, Fp.mul(x, CURVE.a)), CURVE.b);
    }
    function isValidXY(x, y) {
      const left = Fp.sqr(y);
      const right = weierstrassEquation(x);
      return Fp.eql(left, right);
    }
    if (!isValidXY(CURVE.Gx, CURVE.Gy))
      throw new Error("bad curve params: generator point");
    const _4a3 = Fp.mul(Fp.pow(CURVE.a, _3n2), _4n3);
    const _27b2 = Fp.mul(Fp.sqr(CURVE.b), BigInt(27));
    if (Fp.is0(Fp.add(_4a3, _27b2)))
      throw new Error("bad curve params: a or b");
    function acoord(title, n, banZero = false) {
      if (!Fp.isValid(n) || banZero && Fp.is0(n))
        throw new RangeError(`bad point coordinate ${title}`);
      return typeof n === "object" && n !== null ? Fp.create(n) : n;
    }
    function aprjpoint(other) {
      if (!(other instanceof Point))
        throw new Error("Weierstrass Point expected");
    }
    function splitEndoScalarN(k) {
      if (!endo || !endo.basises)
        throw new Error("no endo");
      return _splitEndoScalar(k, endo.basises, Fn.ORDER);
    }
    function pushWnafPair(points, scalars, p, k) {
      if (!Fn.isValid(k))
        throw new RangeError("invalid scalar: out of range");
      if (endo) {
        const { k1neg, k1, k2neg, k2 } = splitEndoScalarN(k);
        const psi = new Point(Fp.mul(p.X, endo.beta), p.Y, p.Z);
        points.push(k1neg ? p.negate() : p, k2neg ? psi.negate() : psi);
        scalars.push(k1, k2);
      } else {
        points.push(p);
        scalars.push(k);
      }
    }
    const validityCache = /* @__PURE__ */ new WeakSet();
    const _Point = class _Point {
      /** Does NOT validate if the point is valid. Use `.assertValidity()`. */
      constructor(X, Y, Z) {
        __publicField(this, "X");
        __publicField(this, "Y");
        __publicField(this, "Z");
        this.X = acoord("x", X);
        this.Y = acoord("y", Y, true);
        this.Z = acoord("z", Z);
        Object.freeze(this);
      }
      static CURVE() {
        return CURVE;
      }
      /** Does NOT validate if the point is valid. Use `.assertValidity()`. */
      static fromAffine(p) {
        const { x, y } = p || {};
        if (!p || !Fp.isValid(x) || !Fp.isValid(y))
          throw new Error("invalid affine point");
        if (p instanceof _Point)
          throw new Error("projective point not allowed");
        if (Fp.is0(x) && Fp.is0(y))
          return _Point.ZERO;
        return new _Point(x, y, Fp.ONE);
      }
      static fromBytes(bytes) {
        const P = _Point.fromAffine(decodePoint(abytes3(bytes, void 0, "point")));
        P.assertValidity();
        return P;
      }
      static fromHex(hex) {
        return _Point.fromBytes(hexToBytes2(hex));
      }
      get x() {
        return this.toAffine().x;
      }
      get y() {
        return this.toAffine().y;
      }
      /**
       * @param isLazy - true will defer table computation until the first multiplication
       */
      precompute(windowSize = 6, isLazy = true) {
        abool3(isLazy, "isLazy");
        wnaf.setWindowSize(this, windowSize);
        if (!isLazy)
          this.multiply(_3n2);
        return this;
      }
      // TODO: return `this`
      /** A point on curve is valid if it conforms to equation. */
      assertValidity() {
        const p = this;
        if (p.is0()) {
          if (allowInfinityPoint && Fp.is0(p.X) && Fp.is0(p.Z))
            return;
          throw new RangeError("bad point: ZERO");
        }
        if (validityCache.has(p))
          return;
        const { X, Y, Z } = p;
        const Z2 = Fp.sqr(Z);
        const left = Fp.mul(Fp.sqr(Y), Z);
        const X3 = Fp.mul(Fp.sqr(X), X);
        const right = Fp.add(Fp.add(X3, mulA(Fp.mul(X, Z2))), Fp.mul(CURVE.b, Fp.mul(Z2, Z)));
        if (!Fp.eql(left, right))
          throw new RangeError("bad point: equation left != right");
        if (!p.isTorsionFree())
          throw new RangeError("bad point: not in prime-order subgroup");
        validityCache.add(p);
      }
      hasEvenY() {
        const { y } = this.toAffine();
        if (!Fp.isOdd)
          throw new Error("Field doesn't support isOdd");
        return !Fp.isOdd(y);
      }
      /** Compare one point to another. */
      equals(other) {
        aprjpoint(other);
        const { X: X1, Y: Y1, Z: Z1 } = this;
        const { X: X2, Y: Y2, Z: Z2 } = other;
        const U1 = Fp.eql(Fp.mul(X1, Z2), Fp.mul(X2, Z1));
        const U2 = Fp.eql(Fp.mul(Y1, Z2), Fp.mul(Y2, Z1));
        return U1 && U2;
      }
      /** Flips point to one corresponding to (x, -y) in Affine coordinates. */
      negate() {
        return new _Point(this.X, Fp.neg(this.Y), this.Z);
      }
      // Renes-Costello-Batina exception-free doubling formula.
      // There is 30% faster Jacobian formula, but it is not complete.
      // https://eprint.iacr.org/2015/1060, algorithm 3
      // Cost: 8M + 3S + 3*a + 2*b3 + 15add.
      double() {
        const { X: X1, Y: Y1, Z: Z1 } = this;
        if (isAm3) {
          let t02 = Fp.sqr(X1), t12 = Fp.sqr(Y1), t22 = Fp.sqr(Z1);
          let t32 = Fp.mul(X1, Y1);
          t32 = Fp.addN(t32, t32);
          let Z32 = Fp.mul(X1, Z1);
          Z32 = Fp.addN(Z32, Z32);
          let Y32 = Fp.mul(B, t22);
          Y32 = Fp.subN(Y32, Z32);
          let X32 = Fp.addN(Y32, Y32);
          Y32 = Fp.addN(X32, Y32);
          X32 = Fp.subN(t12, Y32);
          Y32 = Fp.addN(t12, Y32);
          Y32 = Fp.mul(X32, Y32);
          X32 = Fp.mul(X32, t32);
          t32 = Fp.addN(t22, t22);
          t22 = Fp.addN(t22, t32);
          Z32 = Fp.mul(B, Z32);
          Z32 = Fp.subN(Z32, t22);
          Z32 = Fp.subN(Z32, t02);
          t32 = Fp.addN(Z32, Z32);
          Z32 = Fp.addN(Z32, t32);
          t32 = Fp.addN(t02, t02);
          t02 = Fp.addN(t32, t02);
          t02 = Fp.subN(t02, t22);
          t02 = Fp.mul(t02, Z32);
          Y32 = Fp.add(Y32, t02);
          t02 = Fp.mul(Y1, Z1);
          t02 = Fp.addN(t02, t02);
          Z32 = Fp.mul(t02, Z32);
          X32 = Fp.sub(X32, Z32);
          Z32 = Fp.mul(t02, t12);
          Z32 = Fp.add(Z32, Z32);
          Z32 = Fp.add(Z32, Z32);
          return new _Point(X32, Y32, Z32);
        }
        let X3 = Fp.ZERO, Y3 = Fp.ZERO, Z3 = Fp.ZERO;
        let t0 = Fp.mul(X1, X1);
        let t1 = Fp.mul(Y1, Y1);
        let t2 = Fp.mul(Z1, Z1);
        let t3 = Fp.mul(X1, Y1);
        t3 = Fp.add(t3, t3);
        Z3 = Fp.mul(X1, Z1);
        Z3 = Fp.add(Z3, Z3);
        X3 = mulA(Z3);
        Y3 = Fp.mul(b3, t2);
        Y3 = Fp.add(X3, Y3);
        X3 = Fp.sub(t1, Y3);
        Y3 = Fp.add(t1, Y3);
        Y3 = Fp.mul(X3, Y3);
        X3 = Fp.mul(t3, X3);
        Z3 = Fp.mul(b3, Z3);
        t2 = mulA(t2);
        t3 = Fp.sub(t0, t2);
        t3 = mulA(t3);
        t3 = Fp.add(t3, Z3);
        Z3 = Fp.add(t0, t0);
        t0 = Fp.add(Z3, t0);
        t0 = Fp.add(t0, t2);
        t0 = Fp.mul(t0, t3);
        Y3 = Fp.add(Y3, t0);
        t2 = Fp.mul(Y1, Z1);
        t2 = Fp.add(t2, t2);
        t0 = Fp.mul(t2, t3);
        X3 = Fp.sub(X3, t0);
        Z3 = Fp.mul(t2, t1);
        Z3 = Fp.add(Z3, Z3);
        Z3 = Fp.add(Z3, Z3);
        return new _Point(X3, Y3, Z3);
      }
      // Renes-Costello-Batina exception-free addition formula.
      // There is 30% faster Jacobian formula, but it is not complete.
      // https://eprint.iacr.org/2015/1060, algorithm 1
      // Cost: 12M + 0S + 3*a + 3*b3 + 23add.
      add(other) {
        aprjpoint(other);
        const { X: X1, Y: Y1, Z: Z1 } = this;
        const { X: X2, Y: Y2, Z: Z2 } = other;
        if (isAm3) {
          let t02 = Fp.mul(X1, X2), t12 = Fp.mul(Y1, Y2), t22 = Fp.mul(Z1, Z2);
          let t32 = Fp.addN(X1, Y1);
          let t42 = Fp.addN(X2, Y2);
          t32 = Fp.mul(t32, t42);
          t42 = Fp.addN(t02, t12);
          t32 = Fp.subN(t32, t42);
          t42 = Fp.addN(Y1, Z1);
          let X32 = Fp.addN(Y2, Z2);
          t42 = Fp.mul(t42, X32);
          X32 = Fp.addN(t12, t22);
          t42 = Fp.subN(t42, X32);
          X32 = Fp.addN(X1, Z1);
          let Y32 = Fp.addN(X2, Z2);
          X32 = Fp.mul(X32, Y32);
          Y32 = Fp.addN(t02, t22);
          Y32 = Fp.subN(X32, Y32);
          let Z32 = Fp.mul(B, t22);
          X32 = Fp.subN(Y32, Z32);
          Z32 = Fp.addN(X32, X32);
          X32 = Fp.addN(X32, Z32);
          Z32 = Fp.subN(t12, X32);
          X32 = Fp.addN(t12, X32);
          Y32 = Fp.mul(B, Y32);
          t12 = Fp.addN(t22, t22);
          t22 = Fp.addN(t12, t22);
          Y32 = Fp.subN(Y32, t22);
          Y32 = Fp.subN(Y32, t02);
          t12 = Fp.addN(Y32, Y32);
          Y32 = Fp.addN(t12, Y32);
          t12 = Fp.addN(t02, t02);
          t02 = Fp.addN(t12, t02);
          t02 = Fp.subN(t02, t22);
          t12 = Fp.mul(t42, Y32);
          t22 = Fp.mul(t02, Y32);
          Y32 = Fp.mul(X32, Z32);
          Y32 = Fp.add(Y32, t22);
          X32 = Fp.mul(t32, X32);
          X32 = Fp.sub(X32, t12);
          Z32 = Fp.mul(t42, Z32);
          t12 = Fp.mul(t32, t02);
          Z32 = Fp.add(Z32, t12);
          return new _Point(X32, Y32, Z32);
        }
        let X3 = Fp.ZERO, Y3 = Fp.ZERO, Z3 = Fp.ZERO;
        let t0 = Fp.mul(X1, X2);
        let t1 = Fp.mul(Y1, Y2);
        let t2 = Fp.mul(Z1, Z2);
        let t3 = Fp.add(X1, Y1);
        let t4 = Fp.add(X2, Y2);
        t3 = Fp.mul(t3, t4);
        t4 = Fp.add(t0, t1);
        t3 = Fp.sub(t3, t4);
        t4 = Fp.add(X1, Z1);
        let t5 = Fp.add(X2, Z2);
        t4 = Fp.mul(t4, t5);
        t5 = Fp.add(t0, t2);
        t4 = Fp.sub(t4, t5);
        t5 = Fp.add(Y1, Z1);
        X3 = Fp.add(Y2, Z2);
        t5 = Fp.mul(t5, X3);
        X3 = Fp.add(t1, t2);
        t5 = Fp.sub(t5, X3);
        Z3 = mulA(t4);
        X3 = Fp.mul(b3, t2);
        Z3 = Fp.add(X3, Z3);
        X3 = Fp.sub(t1, Z3);
        Z3 = Fp.add(t1, Z3);
        Y3 = Fp.mul(X3, Z3);
        t1 = Fp.add(t0, t0);
        t1 = Fp.add(t1, t0);
        t2 = mulA(t2);
        t4 = Fp.mul(b3, t4);
        t1 = Fp.add(t1, t2);
        t2 = Fp.sub(t0, t2);
        t2 = mulA(t2);
        t4 = Fp.add(t4, t2);
        t0 = Fp.mul(t1, t4);
        Y3 = Fp.add(Y3, t0);
        t0 = Fp.mul(t5, t4);
        X3 = Fp.mul(t3, X3);
        X3 = Fp.sub(X3, t0);
        t0 = Fp.mul(t3, t1);
        Z3 = Fp.mul(t5, Z3);
        Z3 = Fp.add(Z3, t0);
        return new _Point(X3, Y3, Z3);
      }
      subtract(other) {
        aprjpoint(other);
        return this.add(other.negate());
      }
      is0() {
        return this.equals(_Point.ZERO);
      }
      /**
       * Constant time multiplication.
       * Uses precomputed tables (signed fixed-window wNAF) when available.
       * Uses scalar blinding and avoids endomorphism splitting in the secret-scalar path.
       * @param scalar - by which the point would be multiplied
       * @returns New point
       */
      multiply(scalar) {
        if (!Fn.isValidNot0(scalar))
          throw new RangeError("invalid scalar: out of range");
        const { p, f } = wnaf.mulSecret(this, scalar, cofactor, normalize);
        return normalize([p, f])[0];
      }
      /**
       * Non-constant-time multiplication. Uses width-4 wNAF with GLV endomorphism splitting
       * when available (two half-width scalars sharing one halved doubling chain).
       * It's faster, but should only be used when you don't care about
       * an exposed secret key e.g. sig verification, which works over *public* keys.
       */
      multiplyUnsafe(scalar) {
        const p = this;
        const sc = scalar;
        if (!Fn.isValid(sc))
          throw new RangeError("invalid scalar: out of range");
        if (sc === _0n5 || p.is0())
          return _Point.ZERO;
        if (sc === _1n4)
          return p;
        if (wnaf.hasWindowSize(this))
          return wnaf.mulUnsafe(p, sc, normalize);
        const points = [];
        const scalars = [];
        pushWnafPair(points, scalars, p, sc);
        return mulAddUnsafe(_Point, points, scalars);
      }
      /**
       * Non-constant-time double-scalar multiplication `a⋅this + b⋅other` (Strauss–Shamir).
       * Both walks share one doubling chain via {@link mulAddUnsafe}, and GLV endomorphism
       * (when available) halves the chain again by splitting each scalar into two half-width
       * parts. Used by ECDSA verification and public-key recovery for `R = u1⋅G + u2⋅P`.
       * Only for public scalars.
       */
      mulAddUnsafe(a, other, b) {
        aprjpoint(other);
        const points = [];
        const scalars = [];
        pushWnafPair(points, scalars, this, a);
        pushWnafPair(points, scalars, other, b);
        return mulAddUnsafe(_Point, points, scalars);
      }
      /**
       * Converts Projective point to affine (x, y) coordinates.
       * (X, Y, Z) ∋ (x=X/Z, y=Y/Z).
       * @param invertedZ - Z^-1 (inverted zero) - optional, precomputation is useful for invertBatch
       */
      toAffine(invertedZ) {
        const p = this;
        let iz = invertedZ;
        if (iz != null && !Fp.isValid(iz))
          throw new RangeError('"invertedZ" expected valid field element');
        const { X, Y, Z } = p;
        if (Fp.eql(Z, Fp.ONE))
          return { x: X, y: Y };
        const is0 = p.is0();
        if (iz == null)
          iz = is0 ? Fp.ONE : Fp.inv(Z);
        const x = Fp.mul(X, iz);
        const y = Fp.mul(Y, iz);
        const zz = Fp.mul(Z, iz);
        if (is0)
          return { x: Fp.ZERO, y: Fp.ZERO };
        if (!Fp.eql(zz, Fp.ONE))
          throw new Error("invZ was invalid");
        return { x, y };
      }
      /**
       * Checks whether Point is free of torsion elements (is in prime subgroup).
       * Always torsion-free for cofactor=1 curves.
       */
      isTorsionFree() {
        if (cofactor === _1n4)
          return true;
        if (isTorsionFree)
          return isTorsionFree(_Point, this);
        return wnaf.mulUnsafe(this, CURVE_ORDER).is0();
      }
      clearCofactor() {
        if (cofactor === _1n4)
          return this;
        if (clearCofactor)
          return clearCofactor(_Point, this);
        return cofactor < Fn.ORDER ? this.multiplyUnsafe(cofactor) : wnaf.mulUnsafe(this, cofactor, normalize);
      }
      isSmallOrder() {
        if (cofactor === _1n4)
          return this.is0();
        return this.clearCofactor().is0();
      }
      toBytes(isCompressed = true) {
        abool3(isCompressed, "isCompressed");
        this.assertValidity();
        return encodePoint(_Point, this, isCompressed);
      }
      toHex(isCompressed = true) {
        return bytesToHex2(this.toBytes(isCompressed));
      }
      toString() {
        return `<Point ${this.is0() ? "ZERO" : this.toHex()}>`;
      }
    };
    __publicField(_Point, "BASE", new _Point(CURVE.Gx, CURVE.Gy, Fp.ONE));
    __publicField(_Point, "ZERO", new _Point(Fp.ZERO, Fp.ONE, Fp.ZERO));
    __publicField(_Point, "Fp", Fp);
    __publicField(_Point, "Fn", Fn);
    let Point = _Point;
    const normalize = (points) => normalizeZ(Point, points);
    const wnaf = new ScalarMultiplier(Point, randomBytes4);
    if (wnaf.bits >= 6)
      Point.BASE.precompute(6);
    Object.freeze(Point.prototype);
    Object.freeze(Point);
    return Point;
  }
  function pprefix(hasEvenY) {
    return Uint8Array.of(hasEvenY ? 2 : 3);
  }
  function getWLengths(Fp, Fn) {
    return {
      secretKey: Fn.BYTES,
      publicKey: 1 + Fp.BYTES,
      publicKeyUncompressed: 1 + 2 * Fp.BYTES,
      publicKeyHasPrefix: true,
      // Raw compact `(r || s)` signature width; DER and recovered signatures use
      // different lengths outside this helper.
      signature: 2 * Fn.BYTES
    };
  }
  function ecdh(Point, ecdhOpts = {}) {
    validatePointCons(Point);
    validateObject(ecdhOpts, {}, { randomBytes: "function" });
    const { Fn } = Point;
    const randomBytes_ = _getOwnOption(ecdhOpts, "randomBytes") ?? randomBytes3;
    const lengths = Object.assign(getWLengths(Point.Fp, Fn), {
      seed: Math.max(getMinHashLength(Fn.ORDER), 16)
    });
    function isValidSecretKey(secretKey) {
      try {
        const num = Fn.fromBytes(secretKey);
        return Fn.isValidNot0(num);
      } catch (error) {
        return false;
      }
    }
    function isValidPublicKey(publicKey, isCompressed) {
      const { publicKey: comp, publicKeyUncompressed } = lengths;
      if (isCompressed !== void 0)
        abool3(isCompressed, "isCompressed");
      try {
        const l = publicKey.length;
        if (isCompressed === true && l !== comp)
          return false;
        if (isCompressed === false && l !== publicKeyUncompressed)
          return false;
        return !Point.fromBytes(publicKey).is0();
      } catch (error) {
        return false;
      }
    }
    function randomSecretKey(seed) {
      seed = seed === void 0 ? randomBytes_(lengths.seed) : seed;
      return mapHashToField(abytes3(seed, lengths.seed, "seed"), Fn.ORDER);
    }
    function getPublicKey(secretKey, isCompressed = true) {
      return Point.BASE.multiply(Fn.fromBytes(secretKey)).toBytes(isCompressed);
    }
    function isProbPub(item) {
      const { secretKey, publicKey, publicKeyUncompressed } = lengths;
      const allowedLengths = Fn._lengths;
      if (!isBytes3(item))
        return void 0;
      const l = abytes3(item, void 0, "key").length;
      const isPub = l === publicKey || l === publicKeyUncompressed;
      const isSec = l === secretKey || !!allowedLengths?.includes(l);
      if (isPub && isSec)
        return void 0;
      return isPub;
    }
    function getSharedSecret(secretKeyA, publicKeyB, isCompressed = true) {
      if (isProbPub(secretKeyA) === true)
        throw new Error("first arg must be private key");
      if (isProbPub(publicKeyB) === false)
        throw new Error("second arg must be public key");
      const s = Fn.fromBytes(secretKeyA);
      const b = Point.fromBytes(publicKeyB);
      if (b.is0())
        throw new Error("invalid public key: point at infinity");
      return b.multiply(s).toBytes(isCompressed);
    }
    const utils = {
      isValidSecretKey,
      isValidPublicKey,
      randomSecretKey
    };
    const keygen = createKeygen(randomSecretKey, getPublicKey);
    Object.freeze(utils);
    Object.freeze(lengths);
    return Object.freeze({ getPublicKey, getSharedSecret, keygen, Point, utils, lengths });
  }
  function ecdsa(Point, hash, ecdsaOpts = {}) {
    validatePointCons(Point);
    const hash_ = hash;
    ahash(hash_);
    validateObject(ecdsaOpts, {}, {
      hmac: "function",
      lowS: "boolean",
      randomBytes: "function",
      bits2int: "function",
      bits2int_modN: "function"
    });
    const opts = /* @__PURE__ */ Object.create(null);
    for (const k of ["hmac", "lowS", "randomBytes", "bits2int", "bits2int_modN"]) {
      const v = _getOwnOption(ecdsaOpts, k);
      if (v !== void 0)
        opts[k] = v;
    }
    const randomBytes4 = opts.randomBytes === void 0 ? randomBytes3 : opts.randomBytes;
    const hmac2 = opts.hmac === void 0 ? (key, msg) => hmac(hash_, key, msg) : opts.hmac;
    const { Fp, Fn } = Point;
    const { ORDER: CURVE_ORDER, BITS: fnBits } = Fn;
    const blindLength = getMinHashLength(CURVE_ORDER);
    const csprng = probeRandomBytes(randomBytes4, blindLength);
    const { keygen, getPublicKey, getSharedSecret, utils, lengths } = ecdh(Point, opts);
    const defaultSigOpts = {
      prehash: true,
      lowS: typeof opts.lowS === "boolean" ? opts.lowS : true,
      format: "compact",
      extraEntropy: false
    };
    const hasLargeRecoveryLifts = CURVE_ORDER * _2n2 + _1n4 < Fp.ORDER;
    function isBiggerThanHalfOrder(number) {
      const HALF = CURVE_ORDER >> _1n4;
      return number > HALF;
    }
    function validateRS(title, num) {
      if (!Fn.isValidNot0(num))
        throw new Error(`invalid signature ${title}: out of range 1..Point.Fn.ORDER`);
      return num;
    }
    function assertFieldSignIsSupported() {
      if (!Fp.isOdd)
        throw new Error("Field doesn't support isOdd");
    }
    function getRecoveryBit(x, y, r) {
      assertFieldSignIsSupported();
      return (x === r ? 0 : 2) | Number(Fp.isOdd(y));
    }
    function assertRecoverableCurve() {
      if (hasLargeRecoveryLifts)
        throw new Error('"recovered" sig type is not supported for cofactor >2 curves');
    }
    function validateSigLength(bytes, format) {
      validateSigFormat(format);
      const size = lengths.signature;
      const sizer = format === "compact" ? size : format === "recovered" ? size + 1 : void 0;
      return abytes3(bytes, sizer);
    }
    class Signature {
      constructor(r, s, recovery) {
        __publicField(this, "r");
        __publicField(this, "s");
        __publicField(this, "recovery");
        this.r = validateRS("r", r);
        this.s = validateRS("s", s);
        if (recovery != null) {
          assertRecoverableCurve();
          if (![0, 1, 2, 3].includes(recovery))
            throw new Error("invalid recovery id");
          this.recovery = recovery;
        }
        Object.freeze(this);
      }
      static fromBytes(bytes, format = defaultSigOpts.format) {
        validateSigLength(bytes, format);
        let recid;
        if (format === "der") {
          if (bytes.length > 2 * Fn.BYTES + 16)
            throw new DER.Err("invalid signature: DER signature too long");
          const { r: r2, s: s2 } = DER.toSig(abytes3(bytes), Fn.BYTES + 1);
          return new Signature(r2, s2);
        }
        if (format === "recovered") {
          recid = bytes[0];
          format = "compact";
          bytes = bytes.subarray(1);
        }
        const L = lengths.signature / 2;
        const r = bytes.subarray(0, L);
        const s = bytes.subarray(L, L * 2);
        return new Signature(Fn.fromBytes(r), Fn.fromBytes(s), recid);
      }
      static fromHex(hex, format) {
        return this.fromBytes(hexToBytes2(hex), format);
      }
      assertRecovery() {
        const { recovery } = this;
        if (recovery == null)
          throw new Error("invalid recovery id: must be present");
        return recovery;
      }
      addRecoveryBit(recovery) {
        return new Signature(this.r, this.s, recovery);
      }
      // Unlike the top-level helper below, this method expects a digest that has
      // already been hashed to the curve's message representative.
      recoverPublicKey(messageHash) {
        const { r, s } = this;
        const recovery = this.assertRecovery();
        const radj = recovery === 2 || recovery === 3 ? r + CURVE_ORDER : r;
        if (!Fp.isValid(radj))
          throw new Error("invalid recovery id: sig.r+curve.n != R.x");
        const x = Fp.toBytes(radj);
        const R = Point.fromBytes(concatBytes3(pprefix((recovery & 1) === 0), x));
        const ir = Fn.inv(radj);
        const h = bits2int_modN(abytes3(messageHash, void 0, "msgHash"));
        const u1 = Fn.create(-h * ir);
        const u2 = Fn.create(s * ir);
        const Q = Point.BASE.mulAddUnsafe(u1, R, u2);
        if (Q.is0())
          throw new Error("invalid recovery: point at infinify");
        Q.assertValidity();
        return Q;
      }
      // Signatures should be low-s, to prevent malleability.
      hasHighS() {
        return isBiggerThanHalfOrder(this.s);
      }
      toBytes(format = defaultSigOpts.format) {
        validateSigFormat(format);
        if (format === "der")
          return hexToBytes2(DER.hexFromSig(this));
        const { r, s } = this;
        const rb = Fn.toBytes(r);
        const sb = Fn.toBytes(s);
        if (format === "recovered") {
          assertRecoverableCurve();
          return concatBytes3(Uint8Array.of(this.assertRecovery()), rb, sb);
        }
        return concatBytes3(rb, sb);
      }
      toHex(format) {
        return bytesToHex2(this.toBytes(format));
      }
    }
    Object.freeze(Signature.prototype);
    Object.freeze(Signature);
    const bits2int = opts.bits2int === void 0 ? function bits2int_def(bytes) {
      if (bytes.length > 8192)
        throw new Error("input is too large");
      const num = bytesToNumberBE(bytes);
      const delta = bytes.length * 8 - fnBits;
      return delta > 0 ? num >> BigInt(delta) : num;
    } : opts.bits2int;
    const bits2int_modN = opts.bits2int_modN === void 0 ? function bits2int_modN_def(bytes) {
      return Fn.create(bits2int(bytes));
    } : opts.bits2int_modN;
    const ORDER_MASK = bitMask(fnBits);
    function int2octets(num) {
      aInRange("num < 2^" + fnBits, num, _0n5, ORDER_MASK);
      return Fn.toBytes(num);
    }
    function validateMsgAndHash(message, prehash) {
      abytes3(message, void 0, "message");
      return prehash ? abytes3(hash_(message), void 0, "prehashed message") : message;
    }
    function prepSig(message, secretKey, opts2) {
      const { lowS, prehash, extraEntropy, format } = validateSigOpts(opts2, defaultSigOpts);
      message = validateMsgAndHash(message, prehash);
      const h1int = bits2int_modN(message);
      const d = Fn.fromBytes(secretKey);
      if (!Fn.isValidNot0(d))
        throw new Error("invalid private key");
      const seedArgs = [int2octets(d), int2octets(h1int)];
      if (extraEntropy !== false) {
        const e = extraEntropy === true ? randomBytes4(lengths.secretKey) : extraEntropy;
        seedArgs.push(abytes3(e, void 0, "extraEntropy"));
      }
      const seed = concatBytes3(...seedArgs);
      const m = h1int;
      function k2sig(kBytes) {
        const k = bits2int(kBytes);
        if (!Fn.isValidNot0(k))
          return;
        const q = Point.BASE.multiply(k).toAffine();
        const r = Fn.create(q.x);
        if (r === _0n5)
          return;
        let s;
        if (csprng !== void 0) {
          const b = bytesToNumberBE(mapHashToField(csprng(blindLength), CURVE_ORDER));
          const ibk = Fn.inv(Fn.mul(b, k));
          const bm = Fn.mul(b, m);
          const bd = Fn.mul(b, d);
          s = Fn.create(ibk * Fn.create(bm + bd * r));
        } else {
          const ik = invertCt(k, CURVE_ORDER);
          s = Fn.create(ik * Fn.create(m + r * d));
        }
        if (s === _0n5)
          return;
        let recovery = getRecoveryBit(q.x, q.y, r);
        let normS = s;
        if (lowS && isBiggerThanHalfOrder(s)) {
          normS = Fn.neg(s);
          recovery ^= 1;
        }
        return new Signature(r, normS, hasLargeRecoveryLifts ? void 0 : recovery);
      }
      return { seed, k2sig, format };
    }
    function sign2(message, secretKey, opts2 = {}) {
      const { seed, k2sig, format } = prepSig(message, secretKey, opts2);
      const drbg = createHmacDrbg(hash_.outputLen, Fn.BYTES, hmac2);
      const sig = drbg(seed, k2sig);
      return sig.toBytes(format);
    }
    let publicKeyLengths;
    function getPublicKeyLengths() {
      if (publicKeyLengths !== void 0)
        return publicKeyLengths;
      const res = [];
      const encodings = [
        [Point.BASE, true],
        [Point.BASE, false],
        [Point.ZERO, true]
      ];
      for (const [p, isCompressed] of encodings) {
        try {
          const len = p.toBytes(isCompressed).length;
          if (!res.includes(len))
            res.push(len);
        } catch {
        }
      }
      return publicKeyLengths = res;
    }
    function verify(signature, message, publicKey, opts2 = {}) {
      const { lowS, prehash, format } = validateSigOpts(opts2, defaultSigOpts);
      publicKey = abytes3(publicKey, void 0, "publicKey");
      const pubLens = getPublicKeyLengths();
      if (!pubLens.includes(publicKey.length))
        throw new RangeError(`"publicKey" expected Uint8Array of length ${pubLens.join(" or ")}, got length=${publicKey.length}`);
      message = validateMsgAndHash(message, prehash);
      if (!isBytes3(signature)) {
        const end = signature instanceof Signature ? ", use sig.toBytes()" : "";
        throw new TypeError("verify expects Uint8Array signature" + end);
      }
      validateSigLength(signature, format);
      try {
        const sig = Signature.fromBytes(signature, format);
        const P = Point.fromBytes(publicKey);
        if (P.is0())
          return false;
        if (lowS && sig.hasHighS())
          return false;
        const { r, s } = sig;
        const h = bits2int_modN(message);
        const is = Fn.inv(s);
        const u1 = Fn.create(h * is);
        const u2 = Fn.create(r * is);
        const R = Point.BASE.mulAddUnsafe(u1, P, u2);
        if (R.is0())
          return false;
        const q = R.toAffine();
        const v = Fn.create(q.x);
        if (v !== r)
          return false;
        if (format === "recovered" && sig.recovery !== getRecoveryBit(q.x, q.y, r))
          return false;
        return true;
      } catch (e) {
        return false;
      }
    }
    function recoverPublicKey(signature, message, opts2 = {}) {
      const { prehash } = validateSigOpts(opts2, defaultSigOpts);
      message = validateMsgAndHash(message, prehash);
      return Signature.fromBytes(signature, "recovered").recoverPublicKey(message).toBytes();
    }
    return Object.freeze({
      keygen,
      getPublicKey,
      getSharedSecret,
      utils,
      lengths,
      Point,
      sign: sign2,
      verify,
      recoverPublicKey,
      Signature,
      hash: hash_
    });
  }

  // node_modules/@noble/hashes/hkdf.js
  function extract(hash, ikm, salt) {
    ahash(hash);
    if (salt === void 0)
      salt = new Uint8Array(hash.outputLen);
    return hmac(hash, salt, ikm);
  }
  var HKDF_COUNTER = /* @__PURE__ */ Uint8Array.of(0);
  var EMPTY_BUFFER = /* @__PURE__ */ Uint8Array.of();
  function expand(hash, prk, info, length = 32, _recycled) {
    ahash(hash);
    anumber2(length, "length");
    abytes2(prk, void 0, "prk");
    const olen = hash.outputLen;
    if (prk.length < olen)
      throw new Error('"prk" must be at least HashLen octets');
    if (length > 255 * olen)
      throw new Error("Length must be <= 255*HashLen");
    const blocks = Math.ceil(length / olen);
    if (info === void 0)
      info = EMPTY_BUFFER;
    else
      abytes2(info, void 0, "info");
    if (!blocks) {
      if (_recycled)
        clean2(prk);
      return new Uint8Array();
    }
    const okm = _recycled && blocks === 1 ? prk : new Uint8Array(blocks * olen);
    const { iHash, oHash } = hmac.create(hash, prk);
    const T = _recycled ? prk : new Uint8Array(olen);
    const worker = blocks > 1 ? _recycled?.iHash || hash.create() : void 0;
    for (let counter = 0; counter < blocks - 1; counter++) {
      HKDF_COUNTER[0] = counter + 1;
      const iWork = iHash._cloneInto(worker);
      if (counter)
        iWork.update(T);
      iWork.update(info).update(HKDF_COUNTER).digestInto(T);
      oHash._cloneInto(worker).update(T).digestInto(T);
      okm.set(T, olen * counter);
    }
    HKDF_COUNTER[0] = blocks;
    if (blocks > 1)
      iHash.update(T);
    iHash.update(info).update(HKDF_COUNTER).digestInto(T);
    oHash.update(T).digestInto(T);
    okm.set(T, olen * (blocks - 1));
    iHash.destroy();
    oHash.destroy();
    worker?.destroy();
    if (T !== okm)
      clean2(T);
    clean2(HKDF_COUNTER);
    if (length === okm.length)
      return okm;
    const res = okm.slice(0, length);
    clean2(okm);
    return res;
  }

  // node_modules/@noble/hashes/_u64.js
  var fromNumH = (n) => n / 2 ** 32 | 0;
  var fromNumL = (n) => n >>> 0;
  function setU64FromNum(view, byteOffset, n, isLE2) {
    const h = fromNumH(n);
    const l = fromNumL(n);
    view.setUint32(byteOffset, isLE2 ? l : h, isLE2);
    view.setUint32(byteOffset + 4, isLE2 ? h : l, isLE2);
  }

  // node_modules/@noble/hashes/_md.js
  var HashMD = class {
    constructor(blockLen, outputLen, padOffset, isLE2) {
      __publicField(this, "blockLen");
      __publicField(this, "outputLen");
      __publicField(this, "canXOF", false);
      __publicField(this, "padOffset");
      __publicField(this, "isLE");
      // For partial updates less than block size
      __publicField(this, "buffer");
      __publicField(this, "view");
      __publicField(this, "finished", false);
      __publicField(this, "length", 0);
      __publicField(this, "pos", 0);
      __publicField(this, "destroyed", false);
      anumber2(blockLen, "blockLen");
      anumber2(outputLen, "outputLen");
      anumber2(padOffset, "padOffset");
      abool2(isLE2, "isLE");
      this.blockLen = blockLen;
      this.outputLen = outputLen;
      this.padOffset = padOffset;
      this.isLE = isLE2;
      this.buffer = new Uint8Array(blockLen);
      this.view = createView(this.buffer);
    }
    update(data) {
      aexists2(this);
      abytes2(data);
      const { view, buffer, blockLen } = this;
      const len = data.length;
      let processed = false;
      for (let pos = 0; pos < len; ) {
        const take = Math.min(blockLen - this.pos, len - pos);
        if (take === blockLen) {
          if (len - pos < 2 * blockLen && data.byteLength - pos >= blockLen) {
            buffer.set(len === blockLen ? data : data.subarray(pos, pos + blockLen));
            this.process(view, 0);
            buffer.fill(0);
            pos += blockLen;
            processed = true;
            continue;
          }
          const dataView = createView(data);
          for (; blockLen <= len - pos; pos += blockLen)
            this.process(dataView, pos);
          processed = true;
          continue;
        }
        buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
        this.pos += take;
        pos += take;
        if (this.pos === blockLen) {
          this.process(view, 0);
          this.pos = 0;
          processed = true;
        }
      }
      this.length += data.length;
      if (processed)
        this.roundClean();
      return this;
    }
    digestInto(out) {
      aexists2(this);
      aoutput(out, this);
      this.finished = true;
      const { buffer, view, blockLen, isLE: isLE2 } = this;
      let { pos } = this;
      buffer[pos++] = 128;
      buffer.fill(0, pos);
      if (this.padOffset > blockLen - pos) {
        this.process(view, 0);
        buffer.fill(0);
      }
      setU64FromNum(view, blockLen - 8, this.length * 8, isLE2);
      this.process(view, 0);
      this.roundClean();
      const len = this.outputLen;
      const outLen = len / 4;
      const state = this.get();
      if (len % 4 || outLen > state.length)
        throw new Error("invalid outputLen");
      for (let i = 0, p = 0; i < outLen; i++, p += 4) {
        const w = state[i];
        if (isLE2) {
          out[p] = w;
          out[p + 1] = w >>> 8;
          out[p + 2] = w >>> 16;
          out[p + 3] = w >>> 24;
        } else {
          out[p] = w >>> 24;
          out[p + 1] = w >>> 16;
          out[p + 2] = w >>> 8;
          out[p + 3] = w;
        }
      }
    }
    digest() {
      const { buffer, outputLen } = this;
      this.digestInto(buffer);
      const res = buffer.slice(0, outputLen);
      this.destroy();
      return res;
    }
    _cloneIntoMeta(to) {
      const { buffer, length, finished, destroyed, pos } = this;
      to.destroyed = destroyed;
      to.finished = finished;
      to.length = length;
      to.pos = pos;
      if (pos)
        to.buffer.set(buffer);
      return to;
    }
    clone() {
      return this._cloneInto();
    }
  };
  function _primeRoots(out, fn, check) {
    let h = 0;
    for (let p = 2, i = 0; i < out.length; p++) {
      let d = 2;
      while (p % d)
        d++;
      if (d === p) {
        const w = fn(p) % 1 * 2 ** 32 | 0;
        out[i++] = w;
        h = (h << 5) - h + w | 0;
      }
    }
    if (h !== check)
      throw new Error("invalid SHA2 constants");
    return out;
  }
  var SHA256_IV = /* @__PURE__ */ _primeRoots(
    /* @__PURE__ */ new Uint32Array(8),
    Math.sqrt,
    -1516613119
  );

  // node_modules/@noble/hashes/sha2.js
  var SHA256_K = /* @__PURE__ */ _primeRoots(
    /* @__PURE__ */ new Int32Array(64),
    Math.cbrt,
    -366505483
  );
  var SHA256_W = /* @__PURE__ */ new Int32Array(/* @__PURE__ */ new ArrayBuffer(64));
  var sha256OneShotBusy = false;
  function setBig32(out, pos, word) {
    out[pos] = word >>> 24;
    out[pos + 1] = word >>> 16;
    out[pos + 2] = word >>> 8;
    out[pos + 3] = word;
  }
  var SHA256_S = /* @__PURE__ */ new Int32Array(8);
  function sha256Compress(S, W) {
    let A = S[0], B = S[1], C = S[2], D = S[3], E = S[4], F = S[5], G = S[6], H = S[7];
    let T1 = 0, T2 = 0;
    for (let i = 0; i < 64; i += 2) {
      const j = i & 15;
      let w0 = W[j];
      if (i >= 16) {
        const W15 = W[j + 1 & 15], W22 = W[j + 14 & 15];
        w0 = (w0 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j + 9 & 15] + ((W22 >>> 17 | W22 << 15) ^ (W22 >>> 19 | W22 << 13) ^ W22 >>> 10) | 0) | 0;
        W[j] = w0;
      }
      T1 = ((H + SHA256_K[i] | 0) + w0 | 0) + (G ^ E & (F ^ G)) | 0;
      T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
      T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
      H = G;
      G = F;
      F = E;
      E = D + T1 | 0;
      D = C;
      C = B;
      B = A;
      A = T1 + T2 | 0;
      const j1 = i + 1 & 15;
      let w1 = W[j1];
      if (i >= 16) {
        const W15 = W[j1 + 1 & 15], W22 = W[j1 + 14 & 15];
        w1 = (w1 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j1 + 9 & 15] + ((W22 >>> 17 | W22 << 15) ^ (W22 >>> 19 | W22 << 13) ^ W22 >>> 10) | 0) | 0;
        W[j1] = w1;
      }
      T1 = ((H + SHA256_K[i + 1] | 0) + w1 | 0) + (G ^ E & (F ^ G)) | 0;
      T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
      T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
      H = G;
      G = F;
      F = E;
      E = D + T1 | 0;
      D = C;
      C = B;
      B = A;
      A = T1 + T2 | 0;
    }
    S[0] = A + S[0] | 0;
    S[1] = B + S[1] | 0;
    S[2] = C + S[2] | 0;
    S[3] = D + S[3] | 0;
    S[4] = E + S[4] | 0;
    S[5] = F + S[5] | 0;
    S[6] = G + S[6] | 0;
    S[7] = H + S[7] | 0;
  }
  function sha256OneShotCore(input, len, IV, outputLen, W, S) {
    S.set(IV);
    for (let start = 0; ; start += 64) {
      const blockLen = Math.min(64, Math.max(0, len - start));
      let pos = 0;
      for (; pos + 4 <= blockLen; pos += 4) {
        const offset = start + pos;
        W[pos >>> 2] = input[offset] << 24 | input[offset + 1] << 16 | input[offset + 2] << 8 | input[offset + 3];
      }
      for (let i = pos >>> 2; i < 16; i++)
        W[i] = 0;
      let word = 0;
      let shift = 24;
      for (; pos < blockLen; pos++, shift -= 8)
        word |= input[start + pos] << shift;
      if (len >= start && blockLen < 64)
        W[pos >>> 2] = word | 128 << shift;
      const last = len - start < 56;
      if (last)
        W[15] = len * 8;
      sha256Compress(S, W);
      if (last)
        break;
    }
    const out = new Uint8Array(outputLen);
    for (let pos = 0; pos < outputLen; pos += 4)
      setBig32(out, pos, S[pos >>> 2]);
    return out;
  }
  function sha256HashOneShot(input, len, IV, outputLen) {
    const shared = !sha256OneShotBusy;
    const W = shared ? SHA256_W : new Int32Array(16);
    const S = shared ? SHA256_S : new Int32Array(8);
    if (shared)
      sha256OneShotBusy = true;
    try {
      return sha256OneShotCore(input, len, IV, outputLen, W, S);
    } finally {
      for (let i = 0; i < 16; i++)
        W[i] = 0;
      for (let i = 0; i < 8; i++)
        S[i] = 0;
      if (shared)
        sha256OneShotBusy = false;
    }
  }
  function sha256Wrap(stateful, IV) {
    const outputLen = stateful.outputLen;
    return _wrapShortHash(stateful, 119, (input, len) => sha256HashOneShot(input, len, IV, outputLen));
  }
  var SHA2_32B = class extends HashMD {
    constructor(outputLen, IV) {
      super(64, outputLen, 8, false);
      // Chaining value in one Int32Array(8), updated in place by the shared sha256Compress().
      __publicField(this, "S");
      const S = new Int32Array(8);
      S.set(IV);
      this.S = S;
    }
    get() {
      return this.S;
    }
    _cloneInto(to) {
      (to || (to = new this.constructor())).S.set(this.S);
      return this._cloneIntoMeta(to);
    }
    process(view, offset) {
      for (let i = 0; i < 16; i++, offset += 4)
        SHA256_W[i] = view.getInt32(offset, false);
      sha256Compress(this.S, SHA256_W);
    }
    roundClean() {
      for (let i = 0; i < 16; i++)
        SHA256_W[i] = 0;
    }
    destroy() {
      this.destroyed = true;
      this.buffer.fill(0);
      for (let i = 0; i < 8; i++)
        this.S[i] = 0;
    }
  };
  var _SHA256 = class extends SHA2_32B {
    constructor() {
      super(32, SHA256_IV);
    }
  };
  var sha256 = /* @__PURE__ */ sha256Wrap(
    /* @__PURE__ */ _createHasher(() => new _SHA256(), /* @__PURE__ */ oidNist(1)),
    SHA256_IV
  );

  // gas/push.ts
  var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  function toBase64Url(bytes) {
    let text2 = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
      text2 += ALPHABET[a >> 2] + ALPHABET[(a & 3) << 4 | (b ?? 0) >> 4];
      if (b !== void 0) text2 += ALPHABET[(b & 15) << 2 | (c ?? 0) >> 6];
      if (c !== void 0) text2 += ALPHABET[c & 63];
    }
    return text2;
  }
  function fromBase64Url(text2) {
    const clean3 = text2.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const bytes = [];
    let [bits, held] = [0, 0];
    for (const letter of clean3) {
      const value = ALPHABET.indexOf(letter);
      if (value < 0) throw new Error("Not base64");
      held = (held << 6 | value) & 65535;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push(held >> bits & 255);
      }
    }
    return Uint8Array.from(bytes);
  }
  var utf8 = (text2) => Uint8Array.from(unescape(encodeURIComponent(text2)), (c) => c.charCodeAt(0));
  function join(...parts) {
    const all = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    return all;
  }
  function curve() {
    const Point = weierstrass({
      p: BigInt("0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff"),
      n: BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551"),
      h: BigInt(1),
      a: BigInt("0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc"),
      b: BigInt("0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b"),
      Gx: BigInt("0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296"),
      Gy: BigInt("0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5")
    });
    return ecdsa(Point, sha256);
  }
  function newSenderKeys(random) {
    const p256 = curve();
    const secret2 = p256.utils.randomSecretKey(random(48));
    return { privateKey: toBase64Url(secret2), publicKey: toBase64Url(p256.getPublicKey(secret2, false)) };
  }
  function senderToken(origin, keys, contact, now) {
    const part = (value) => toBase64Url(utf8(JSON.stringify(value)));
    const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: origin, exp: Math.floor(now / 1e3) + 12 * 3600, sub: contact })}`;
    const signature = curve().sign(utf8(body), fromBase64Url(keys.privateKey), { prehash: true });
    return `${body}.${toBase64Url(signature)}`;
  }
  function encryptor(random) {
    const p256 = curve();
    return (message, to) => {
      const theirs = fromBase64Url(to.p256dh);
      const secret2 = p256.utils.randomSecretKey(random(48));
      const ours = p256.getPublicKey(secret2, false);
      const shared = p256.getSharedSecret(secret2, theirs).slice(1);
      const salt = random(16);
      const input = expand(sha256, extract(sha256, shared, fromBase64Url(to.auth)), join(utf8("WebPush: info\0"), theirs, ours), 32);
      const seed = extract(sha256, input, salt);
      const key = expand(sha256, seed, utf8("Content-Encoding: aes128gcm\0"), 16);
      const nonce = expand(sha256, seed, utf8("Content-Encoding: nonce\0"), 12);
      const sealed = gcm(key, nonce).encrypt(join(utf8(JSON.stringify(message)), Uint8Array.of(2)));
      return join(salt, Uint8Array.of(0, 0, 16, 0, ours.length), ours, sealed);
    };
  }
  var SERVICES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^(.+\.)?push\.apple\.com$/, /^(.+\.)?notify\.windows\.com$/];
  function serviceOrigin(endpoint) {
    const host = /^https:\/\/([a-z0-9.-]+)\/[\x21-\x7e]+$/.exec(endpoint)?.[1];
    return host && SERVICES.some((s) => s.test(host)) ? `https://${host}` : null;
  }
  function validSubscription(value) {
    const { endpoint, p256dh, auth } = value ?? {};
    if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string") return null;
    if (endpoint.length > 1e3 || p256dh.length > 100 || auth.length > 50 || !serviceOrigin(endpoint)) return null;
    try {
      if (fromBase64Url(auth).length !== 16 || !curve().utils.isValidPublicKey(fromBase64Url(p256dh), false)) return null;
    } catch {
      return null;
    }
    return { endpoint, p256dh, auth };
  }

  // gas/storage.ts
  var FORMATS = { text: "@", number: "0", decimal: "0.000000", flag: "0" };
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
    Members: { groupId: "text", userId: "text", role: "text", status: "text", shareUntil: "number" },
    Stops: {
      stopId: "text",
      groupId: "text",
      name: "text",
      lat: "decimal",
      lng: "decimal",
      radius: "number",
      createdBy: "text",
      createdAt: "number"
    },
    SOS: { groupId: "text", userId: "text", startedAt: "number" }
  };
  var TABS = Object.keys(COLUMNS);
  var DATA_KEY = "sheet-data-3";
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
        if (typeof cell !== (kind === "flag" ? "boolean" : "number")) throw new Error(`"${tab}" row ${r + 2}, column ${name}: expected a ${kind}`);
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
      range.setNumberFormats(rows.map(() => names.map((name) => FORMATS[kinds[name]])));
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
  var reachedKey = (groupId, userId) => `reached:${groupId}:${userId}`;
  var repliesKey = (groupId, userId) => `replies:${groupId}:${userId}`;
  var tripKey = (groupId, userId) => `trip:${groupId}:${userId}`;
  var liveKeys = (groupId, userId) => [positionKey(groupId, userId), reachedKey(groupId, userId), repliesKey(groupId, userId), tripKey(groupId, userId)];
  function readLive(groupId, userIds) {
    const keys = userIds.flatMap((id) => liveKeys(groupId, id));
    const found = keys.length ? cache().getAll(keys) : {};
    const positions = [];
    const arrivals = [];
    const trips = [];
    const replies = [];
    for (const userId of userIds) {
      const trip = found[tripKey(groupId, userId)];
      if (trip) trips.push({ groupId, userId, trip: JSON.parse(trip) });
      const answers = found[repliesKey(groupId, userId)];
      if (answers) replies.push({ groupId, userId, replies: JSON.parse(answers) });
      const position = found[positionKey(groupId, userId)];
      const reached = found[reachedKey(groupId, userId)];
      if (position) positions.push({ groupId, userId, ...JSON.parse(position) });
      if (reached) arrivals.push({ groupId, userId, reached: JSON.parse(reached) });
    }
    return { positions, arrivals, replies, trips };
  }
  function writeReached(groupId, userId, reached) {
    const recent = Object.entries(reached).filter(([, at]) => Date.now() - at <= ARRIVAL_LIFETIME_MS);
    cache().put(reachedKey(groupId, userId), JSON.stringify(Object.fromEntries(recent)), MAX_CACHE_SECONDS);
  }
  function forgetPeople(groupId, userIds) {
    if (userIds.length) cache().removeAll(userIds.flatMap((id) => liveKeys(groupId, id)));
  }
  function writeReplies(groupId, userId, replies) {
    cache().put(repliesKey(groupId, userId), JSON.stringify(replies), MAX_CACHE_SECONDS);
  }
  function writeTrip(groupId, userId, trip) {
    cache().put(tripKey(groupId, userId), JSON.stringify(trip), MAX_CACHE_SECONDS);
  }
  function writePosition(groupId, userId, position, shareUntil) {
    const seconds = Math.min(MAX_CACHE_SECONDS, Math.ceil((shareUntil - position.updatedAt) / 1e3));
    if (seconds > 0) cache().put(positionKey(groupId, userId), JSON.stringify(position), seconds);
  }
  function forgetPositions(groupId, userIds) {
    if (userIds.length) cache().removeAll(userIds.map((id) => positionKey(groupId, id)));
  }
  function underLimit(what, userId, max) {
    const key = `limit:${what}:${userId}:${Math.floor(Date.now() / 6e4)}`;
    const count = Number(cache().get(key) ?? 0) + 1;
    cache().put(key, String(count), 120);
    return count <= max;
  }

  // gas/alerts.ts
  var CONTACT = "https://github.com/kumaraguruj/GeoGang";
  var MAX_PHONES = 5;
  var WHO_KEY = "alerts-on";
  var personKey = (userId) => `push:${userId}`;
  var store = () => PropertiesService.getScriptProperties();
  var cache2 = () => CacheService.getScriptCache();
  var parse = (json) => json ? JSON.parse(json) : [];
  function senderKeys() {
    const saved = store().getProperty("PUSH_KEYS");
    if (saved) return JSON.parse(saved);
    return withLock(() => {
      const raced = store().getProperty("PUSH_KEYS");
      if (raced) return JSON.parse(raced);
      const fresh = newSenderKeys(randomBytes);
      store().setProperty("PUSH_KEYS", JSON.stringify(fresh));
      return fresh;
    });
  }
  var alertsKey = () => senderKeys().publicKey;
  function save(userId, phones) {
    if (phones.length) store().setProperty(personKey(userId), JSON.stringify(phones));
    else store().deleteProperty(personKey(userId));
    cache2().remove(WHO_KEY);
  }
  function addPhone(userId, value) {
    const phone = validSubscription(value);
    if (!phone) return false;
    withLock(() => {
      for (const [key, json] of Object.entries(store().getProperties())) {
        if (key.startsWith("push:") && key !== personKey(userId) && json.includes(phone.endpoint)) {
          save(key.slice(5), parse(json).filter((p) => p.endpoint !== phone.endpoint));
        }
      }
      save(userId, [...parse(store().getProperty(personKey(userId))).filter((p) => p.endpoint !== phone.endpoint), phone].slice(-MAX_PHONES));
    });
    return true;
  }
  function removePhones(userId, endpoints) {
    withLock(() => save(userId, parse(store().getProperty(personKey(userId))).filter((p) => !endpoints.includes(p.endpoint))));
  }
  function peopleWithAlerts() {
    const hit = cache2().get(WHO_KEY);
    if (hit) return new Set(JSON.parse(hit));
    const people = Object.keys(store().getProperties()).filter((k) => k.startsWith("push:")).map((k) => k.slice(5));
    cache2().put(WHO_KEY, JSON.stringify(people), 21600);
    return new Set(people);
  }
  function alertPeople(userIds, message, onlyEndpoint) {
    try {
      const able = peopleWithAlerts();
      const phones = userIds.filter((id) => able.has(id)).flatMap((userId) => parse(store().getProperty(personKey(userId))).filter((p) => !onlyEndpoint || p.endpoint === onlyEndpoint).map((phone) => ({ userId, phone })));
      if (!phones.length) return 0;
      const keys = senderKeys();
      const encrypt = encryptor(randomBytes);
      const urgent = message.kind === "sos" || message.kind === "coming" || message.kind === "test";
      const token = (origin) => {
        const saved = cache2().get(`push-token:${origin}`);
        if (saved) return saved;
        const fresh = senderToken(origin, keys, CONTACT, Date.now());
        cache2().put(`push-token:${origin}`, fresh, 6 * 3600);
        return fresh;
      };
      const replies = UrlFetchApp.fetchAll(phones.map(({ phone }) => ({
        url: phone.endpoint,
        method: "post",
        contentType: "application/octet-stream",
        // Apps Script wants signed bytes.
        payload: Array.from(encrypt(message, phone), (b) => b > 127 ? b - 256 : b),
        headers: {
          Authorization: `vapid t=${token(serviceOrigin(phone.endpoint))}, k=${keys.publicKey}`,
          "Content-Encoding": "aes128gcm",
          // How long to keep trying a phone that is off or has no signal.
          TTL: String(message.kind === "test" ? 60 : message.kind === "reached" ? 3600 : 12 * 3600),
          Urgency: urgent ? "high" : "normal"
        },
        muteHttpExceptions: true
      })));
      let sent = 0;
      const gone = /* @__PURE__ */ new Map();
      replies.forEach((reply, i) => {
        const { userId, phone } = phones[i];
        const status = reply.getResponseCode();
        if (status >= 200 && status < 300) sent += 1;
        else if (status === 404 || status === 410) gone.set(userId, [...gone.get(userId) ?? [], phone.endpoint]);
        else console.error(`Alert refused by ${serviceOrigin(phone.endpoint)}: ${status} ${reply.getContentText().slice(0, 300)}`);
      });
      for (const [userId, endpoints] of gone) removePhones(userId, endpoints);
      return sent;
    } catch (error) {
      console.error(error instanceof Error ? error.stack : error);
      return 0;
    }
  }

  // gas/main.ts
  var quiet = { dirty() {
  }, groupChanged() {
  }, positionChanged() {
  }, memberRemoved() {
  }, arrivalsChanged() {
  }, repliesChanged() {
  } };
  function text(body, key, max, problem) {
    const value = body[key];
    if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new AppError(400, problem);
    return value.trim();
  }
  var groupIdIn = (body) => text(body, "groupId", 36, "Group not found.");
  var userIdIn = (body) => text(body, "userId", 100, "Person not found.");
  function positionIn(value) {
    const { lat, lng, accuracy, battery } = value ?? {};
    const within = (n, min, max) => typeof n === "number" && n >= min && n <= max;
    if (!within(lat, -90, 90) || !within(lng, -180, 180) || !within(accuracy, 0, 1e5)) throw new AppError(400, "That position is not valid.");
    return { lat, lng, accuracy, ...within(battery, 0, 100) ? { battery: Math.round(battery) } : {} };
  }
  function tripIn(value) {
    const { meters, seconds, movingSeconds } = value ?? {};
    const amount = (n, max) => typeof n === "number" && n >= 0 && n <= max;
    return amount(meters, 1e7) && amount(seconds, 5e6) && amount(movingSeconds, 5e6) ? { meters, seconds, movingSeconds } : null;
  }
  function change(work) {
    return withLock(() => {
      const dirty = /* @__PURE__ */ new Set();
      const groups = new Groups({ ...readSheet(), LastLocations: [] }, scriptCrypto, { ...quiet, dirty: (tab) => dirty.add(tab) });
      const result = work(groups);
      const all = { Users: groups.rows("Users"), Groups: groups.rows("Groups"), Members: groups.rows("Members"), Stops: groups.rows("Stops"), SOS: groups.rows("SOS") };
      const changes = Object.fromEntries(Object.keys(all).filter((t) => dirty.has(t)).map((t) => [t, all[t]]));
      if (Object.keys(changes).length) saveSheet(changes, all);
      return result;
    });
  }
  var peopleIn = (data, groupId) => data.Members.filter((m) => m.groupId === groupId).map((m) => m.userId);
  function tellGroup(from, groupId, userId, about) {
    const others = readCached().Members.filter((m) => m.groupId === groupId && m.status === "active" && m.userId !== from).map((m) => m.userId);
    tellPeople(others, groupId, userId, about);
  }
  function tellPeople(to, groupId, userId, about) {
    const data = readCached();
    alertPeople(to, {
      ...about,
      groupId,
      userId,
      groupName: data.Groups.find((g) => g.groupId === groupId)?.name ?? "",
      person: data.Users.find((u) => u.userId === userId)?.name ?? "Someone"
    });
  }
  function sync(userId, body) {
    const groupId = groupIdIn(body);
    const data = readCached();
    const { positions, ...live } = readLive(groupId, peopleIn(data, groupId));
    const before = { ...live.arrivals.find((a) => a.userId === userId)?.reached };
    const newlyReached = [];
    const groups = new Groups({ ...data, LastLocations: positions }, scriptCrypto, {
      ...quiet,
      arrivalsChanged: (id, who, reached) => {
        writeReached(id, who, reached);
        for (const stop of data.Stops) {
          const at = reached[stop.stopId];
          if (stop.groupId === id && at !== void 0 && at !== before[stop.stopId]) newlyReached.push({ stop: stop.name, at });
        }
      },
      positionChanged: (id, who, position, trip) => {
        if (trip) writeTrip(id, who, trip);
        writePosition(id, who, position, data.Members.find((m) => m.groupId === id && m.userId === who).shareUntil);
      }
    }, Date.now, live);
    const membership = groups.membership(userId, groupId);
    if (!membership) return { type: "removed" };
    if (membership.status === "pending") return { type: "pending", groupName: membership.groupName };
    if (body.position) groups.updatePosition(userId, groupId, positionIn(body.position), tripIn(body.trip));
    for (const reached of newlyReached) tellGroup(userId, groupId, userId, { kind: "reached", ...reached });
    const group = groups.stateFor(userId, groupId);
    const able = peopleWithAlerts();
    for (const member of group.members) member.alerts = able.has(member.id);
    return { type: "state", now: Date.now(), group };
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
      case "sync": {
        const message = sync(userId, body);
        const token = message.type === "state" ? renewSession(body.token) : null;
        return token ? { ...message, token } : message;
      }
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
        return forgetPeople(groupId, [.../* @__PURE__ */ new Set([...before, gone])].filter((id) => !after.has(id)));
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
      case "sos": {
        limit(30);
        const groupId = groupIdIn(body);
        const position = body.position ? positionIn(body.position) : null;
        const isNew = change((groups) => groups.startSos(userId, groupId));
        if (position) sync(userId, { groupId, position });
        if (!isNew) return null;
        const last = readLive(groupId, [userId]).positions[0];
        return tellGroup(userId, groupId, userId, { kind: "sos", at: Date.now(), ...last ? { lat: last.lat, lng: last.lng } : {} });
      }
      case "endSos": {
        const [groupId, about] = [groupIdIn(body), userIdIn(body)];
        if (change((groups) => groups.endSos(userId, groupId, about))) tellGroup(userId, groupId, about, { kind: "safe", at: Date.now() });
        return null;
      }
      case "replySos": {
        const [groupId, sender] = [groupIdIn(body), userIdIn(body)];
        const data = readCached();
        const { replies } = readLive(groupId, [userId]);
        const groups = new Groups({ ...data, LastLocations: [] }, scriptCrypto, { ...quiet, repliesChanged: writeReplies }, Date.now, { replies });
        if (groups.replySos(userId, groupId, sender, body.coming === true)) tellPeople([sender], groupId, userId, { kind: "coming", at: Date.now() });
        return null;
      }
      case "alertsKey":
        viewer();
        return alertsKey();
      case "alertsOn":
        limit(20);
        viewer();
        if (!addPhone(userId, body.subscription)) throw new AppError(400, "This browser\u2019s alerts aren\u2019t supported.");
        return null;
      case "alertsOff":
        return removePhones(userId, [text(body, "endpoint", 1e3, "Phone not found.")]);
      case "testAlert": {
        limit(4);
        const { me } = viewer();
        const endpoint = text(body, "endpoint", 1e3, "Phone not found.");
        Utilities.sleep(8e3);
        const sent = alertPeople([userId], { kind: "test", groupId: groupIdIn(body), groupName: "", userId, person: me.name, at: Date.now() }, endpoint);
        if (!sent) throw new AppError(502, "The test alert couldn\u2019t be sent. Turn alerts off and on again.");
        return null;
      }
      case "addStop": {
        limit(20);
        const name = text(body, "name", 40, "Name the stop, in 40 characters or fewer.");
        const { lat, lng } = positionIn({ lat: body.lat, lng: body.lng, accuracy: 0 });
        const radius = STOP_RADII.find((r) => r === body.radius);
        if (!radius) throw new AppError(400, "Choose how close counts as reached.");
        return change((groups) => groups.addStop(userId, groupIdIn(body), { name, lat, lng, radius }));
      }
      case "removeStop":
        return change((groups) => groups.removeStop(userId, groupIdIn(body), text(body, "stopId", 36, "Stop not found.")));
      default:
        throw new AppError(404, "Unknown request.");
    }
  }
  function doPost(event) {
    let reply;
    try {
      reply = { ok: true, data: handle(JSON.parse(event.postData.contents)) ?? null };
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
/*! Bundled license information:

@noble/ciphers/utils.js:
  (*! noble-ciphers - MIT License (c) 2023 Paul Miller (paulmillr.com) *)

@noble/curves/utils.js:
@noble/curves/abstract/modular.js:
@noble/curves/abstract/curve.js:
@noble/curves/abstract/der.js:
@noble/curves/abstract/weierstrass.js:
  (*! noble-curves - MIT License (c) 2022 Paul Miller (paulmillr.com) *)
*/
function doPost(e) { return GeoGang.doPost(e); }
function doGet() { return GeoGang.doGet(); }
function setup() { GeoGang.setup(); }
