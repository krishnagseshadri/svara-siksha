/**
 * Svara Śikṣā — practice log across devices.
 *
 * Paste this into the Apps Script editor of a Google Sheet
 * (Extensions → Apps Script), then Deploy → New deployment → Web app,
 * "Execute as: Me", "Who has access: Anyone". Copy the /exec address into the app.
 *
 * The Sheet gets two tabs, created on first use:
 *   Students — one row per student: name, a hash of name+PIN (never the PIN), when they joined and were last seen.
 *   Sessions — one row per practice session: when, who, passage, mode, scores, minutes, mistakes, device.
 * Recordings are never sent. To reset a forgotten PIN, delete that student's row in Students
 * (their sessions stay); they can then join again with the same name and a new PIN.
 */

const ST_HEAD = ['Key', 'Name', 'PIN hash', 'Joined', 'Last seen', 'Sessions'];
const SE_HEAD = ['When', 'Student', 'Passage', 'Mode', 'Whole passage', 'Overall', 'Svara', 'Mātrā', 'Varṇa', 'Minutes', 'Mistakes', 'Device', 'Id', 'Data'];

function doGet() { return out({ ok: true, app: 'svara-siksha-log', v: 1 }); }

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const q = JSON.parse(e.postData.contents);
    if (q.op === 'hello') return out(hello(q));
    if (q.op === 'push') return out(push(q));
    if (q.op === 'pull') return out(pull(q));
    return out({ ok: false, err: 'unknown request' });
  } catch (x) {
    return out({ ok: false, err: String(x && x.message || x) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function sheet(name, head) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(name);
  if (!s) { s = ss.insertSheet(name); s.appendRow(head); s.setFrozenRows(1); s.getRange(1, 1, 1, head.length).setFontWeight('bold'); }
  return s;
}

const norm = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();

// finds the student; with create, a new name joins. A known name with the wrong PIN is refused.
function student(q, create) {
  const key = norm(q.name);
  if (!key || !q.pin) throw new Error('name and PIN are needed');
  const s = sheet('Students', ST_HEAD), v = s.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (v[i][0] === key) {
    if (v[i][2] !== q.pin) throw new Error('that PIN does not match this name');
    s.getRange(i + 1, 5).setValue(new Date());
    return { row: i + 1, key, name: v[i][1], count: Number(v[i][5]) || 0 };
  }
  if (!create) throw new Error('this name has not joined yet');
  const name = String(q.name).trim().replace(/\s+/g, ' ');
  s.appendRow([key, name, q.pin, new Date(), new Date(), 0]);
  return { row: s.getLastRow(), key, name, count: 0, isNew: true };
}

function hello(q) { const st = student(q, true); return { ok: true, name: st.name, isNew: !!st.isNew, count: st.count }; }

function push(q) {
  const st = student(q, false), s = sheet('Sessions', SE_HEAD), n = s.getLastRow();
  const have = new Set(n > 1 ? s.getRange(2, 13, n - 1, 1).getValues().map(r => r[0]) : []);
  const rows = [], ids = [];
  (q.sessions || []).forEach(x => {
    const id = st.key + '|' + x.ts + '|' + x.pid; ids.push(x.ts + '|' + x.pid);
    if (have.has(id)) return; have.add(id);
    const sc = x.sc || {}, data = JSON.stringify(Object.assign({}, x, { issues: (x.issues || []).slice(0, 40) })).slice(0, 45000);
    rows.push([new Date(x.ts), st.name, x.title || x.pid, x.mode || '', x.full ? 'yes' : 'part',
      sc.overall == null ? '' : sc.overall, sc.svara == null ? '' : sc.svara, sc.matra == null ? '' : sc.matra, sc.varna == null ? '' : sc.varna,
      Math.round((x.dur || 0) / 6) / 10, (x.issues || []).length, String(q.device || '').slice(0, 40), id, data]);
  });
  if (rows.length) s.getRange(n + 1, 1, rows.length, SE_HEAD.length).setValues(rows);
  sheet('Students', ST_HEAD).getRange(st.row, 6).setValue(st.count + rows.length);
  return { ok: true, added: rows.length, ids };
}

// sessions of this student in rows after `after`; `next` is where the next pull starts
function pull(q) {
  const st = student(q, false), s = sheet('Sessions', SE_HEAD), n = s.getLastRow(), after = Math.max(1, Number(q.after) || 1);
  if (n <= after) return { ok: true, sessions: [], next: n };
  const v = s.getRange(after + 1, 13, n - after, 2).getValues(), pre = st.key + '|', got = [];
  v.forEach(r => { if (String(r[0]).indexOf(pre) === 0) { try { got.push(JSON.parse(r[1])); } catch (_) {} } });
  return { ok: true, sessions: got, next: n };
}
