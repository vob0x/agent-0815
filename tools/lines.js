/* Gibt alle gesprochenen Sätze aus cases.js als JSON [{who,text}] aus (für tools/tts.py und den Test).
   Erfasst Objekte mit {who,text}, {voice,text} sowie say-Felder (Sprecher: who, sonst Nino). */
const fs = require('fs'), vm = require('vm');
const stub = new Proxy(function () { return ''; }, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : stub, apply: () => '' });
const ctx = { Art: stub, Scene0815: stub, console, window: {}, document: stub };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../cases.js', 'utf8') + ';this.__C = buildCases();', ctx);
const out = new Map();
const add = (who, text) => { if (typeof text === 'string' && text.trim() && typeof who === 'string') out.set(who + '|' + text, { who, text }); };
(function walk(o, parentWho) {
  if (!o || typeof o !== 'object') return;
  if (Array.isArray(o)) { o.forEach(x => walk(x, parentWho)); return; }
  if (typeof o.text === 'string' && (o.who || o.voice)) add(o.who || o.voice, o.text);
  if (typeof o.say === 'string') add(o.who || 'nino', o.say);
  for (const k of Object.keys(o)) if (k !== 'scene' && typeof o[k] === 'object') walk(o[k], o.who);
})(ctx.__C);
process.stdout.write(JSON.stringify([...out.values()], null, 1));
