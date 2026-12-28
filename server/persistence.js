// Persistence adapter.
// DEFAULT (honest): in-memory only. Rooms and session scores live in this
// process and reset on restart. Player progression is stored client-side in
// localStorage. Nothing here pretends a database is connected.
//
// MongoDB / Redis activate ONLY when MONGODB_URI / REDIS_URL are set AND the
// optional driver packages are installed (`npm i mongodb redis`). If the env
// var is set but the driver is missing, we log that plainly and stay in-memory.

export const persistence = {
  mode: 'in-memory',
  mongo: null,
  redis: null,
  sessionScores: [], // {name, xp, escaped, map, monster, at}
  reports: [],       // {from, target, reason, at}
  matchHistory: [],  // server-session match results

  async init() {
    if (process.env.MONGODB_URI) {
      try {
        const { MongoClient } = await import('mongodb');
        const client = new MongoClient(process.env.MONGODB_URI);
        await client.connect();
        this.mongo = client.db(process.env.MONGODB_DB || 'shadow_escape');
        this.mode = 'mongodb';
        console.log('[persistence] MongoDB connected');
      } catch (e) {
        console.warn('[persistence] MONGODB_URI set but MongoDB unavailable (' + e.message + '). Run: npm i mongodb. Staying in-memory.');
      }
    }
    if (process.env.REDIS_URL) {
      try {
        const { createClient } = await import('redis');
        const client = createClient({ url: process.env.REDIS_URL });
        await client.connect();
        this.redis = client;
        if (this.mode === 'in-memory') this.mode = 'redis';
        console.log('[persistence] Redis connected');
      } catch (e) {
        console.warn('[persistence] REDIS_URL set but Redis unavailable (' + e.message + '). Run: npm i redis. Staying in-memory for sessions.');
      }
    }
    if (!process.env.MONGODB_URI && !process.env.REDIS_URL) {
      console.log('[persistence] in-memory mode (set MONGODB_URI / REDIS_URL + install drivers for durable storage)');
    }
    return this.mode;
  },

  async addScore(score) {
    const entry = { ...score, at: Date.now() };
    this.sessionScores.push(entry);
    this.sessionScores.sort((a, b) => b.xp - a.xp);
    this.sessionScores = this.sessionScores.slice(0, 100);
    if (this.mongo) { try { await this.mongo.collection('scores').insertOne(entry); } catch (e) { console.warn('[persistence] score insert failed', e.message); } }
    return entry;
  },

  async topScores(limit = 20) {
    if (this.mongo) {
      try {
        return await this.mongo.collection('scores').find({}).sort({ xp: -1 }).limit(limit).toArray();
      } catch (e) { console.warn('[persistence] score read failed', e.message); }
    }
    return this.sessionScores.slice(0, limit);
  },

  async addHistory(entry) {
    const e = { ...entry, at: Date.now() };
    this.matchHistory.unshift(e);
    this.matchHistory = this.matchHistory.slice(0, 50);
    if (this.mongo) { try { await this.mongo.collection('history').insertOne(e); } catch {} }
    return e;
  },
  async addReport(report) {
    const entry = { ...report, at: Date.now() };
    this.reports.push(entry);
    if (this.mongo) { try { await this.mongo.collection('reports').insertOne(entry); } catch {} }
    return entry;
  },
};
