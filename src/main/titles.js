'use strict';
// 把 session 名稱寫回 Claude Code / Codex 自己的紀錄，效果等同在裡面打 /rename：
//   Claude：在 transcript 末尾加一行 {"type":"custom-title","customTitle":...}（Claude 取最後一筆）
//   Codex：在 $CODEX_HOME/session_index.jsonl 加一行 {"id","thread_name","updated_at"}（取最新一筆）
// 這樣 claude -r、codex resume 看到的名稱就跟這個程式一致，也不用在終端機裡自動打字。
const fs = require('fs');
const path = require('path');
const { readTail } = require('./jsonl');

function claudeCurrentTitle(file) {
  const entries = readTail(file, 256 * 1024);
  for (let i = entries.length - 1; i >= 0; i--) if (entries[i].type === 'custom-title') return entries[i].customTitle || null;
  return null;
}

// 追加一行 JSON；只讀最後一個位元組判斷要不要先補換行（transcript 可達數百 MB，不整檔讀）
function appendLine(file, obj) {
  const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
  let nl = '';
  if (size) {
    const fd = fs.openSync(file, 'r');
    const last = Buffer.alloc(1);
    fs.readSync(fd, last, 0, 1, size - 1);
    fs.closeSync(fd);
    if (last[0] !== 0x0a) nl = '\n';
  }
  fs.appendFileSync(file, `${nl}${JSON.stringify(obj)}\n`);
}

/** @returns {boolean} 是否已寫入（false 代表 transcript 還沒建立，稍後再試） */
function setClaudeTitle(file, sessionId, name) {
  if (!file || !fs.existsSync(file)) return false;
  if (claudeCurrentTitle(file) === name) return true;
  appendLine(file, { type: 'custom-title', customTitle: name, sessionId });
  return true;
}

function codexIndexFile(codexHome) {
  return path.join(codexHome, 'session_index.jsonl');
}

const indexCache = new Map(); // file -> { mtimeMs, size, names }

/** id -> 最新的 thread_name */
function readCodexNames(codexHome) {
  const file = codexIndexFile(codexHome);
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    return new Map();
  }
  const hit = indexCache.get(file);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.names;
  const names = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (e.id && typeof e.thread_name === 'string') names.set(e.id, e.thread_name);
    } catch {}
  }
  indexCache.set(file, { mtimeMs: st.mtimeMs, size: st.size, names });
  return names;
}

function setCodexTitle(codexHome, sessionId, name) {
  if (readCodexNames(codexHome).get(sessionId) === name) return true;
  fs.mkdirSync(codexHome, { recursive: true });
  appendLine(codexIndexFile(codexHome), { id: sessionId, thread_name: name, updated_at: new Date().toISOString() });
  return true;
}

module.exports = { setClaudeTitle, setCodexTitle, readCodexNames };
