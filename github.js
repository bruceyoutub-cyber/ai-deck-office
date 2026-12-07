/* AI Deck Office — GitHub 저장소 읽기/쓰기 (브라우저와 Node 양쪽에서 동작)
   토큰은 이 파일이나 저장소에 넣지 않는다. 브라우저에서는 그 기기의 localStorage에만 보관한다. */
(function (root) {
  'use strict';
  const API = 'https://api.github.com';
  const b64e = s => {
    const bytes = new TextEncoder().encode(s); let b = '';
    for (let i = 0; i < bytes.length; i += 0x8000) b += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(b);
  };
  const b64d = s => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/\s/g, '')), c => c.charCodeAt(0)));
  const encPath = p => p.split('/').map(encodeURIComponent).join('/');

  class GitHubStore {
    constructor({ owner, repo, branch, token }) {
      this.owner = owner; this.repo = repo; this.branch = branch || 'main'; this.token = token;
      this.cache = {}; // path -> { sha, data }
    }
    async req(path, opt = {}) {
      const url = path.startsWith('http') ? path : `${API}/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}${path}`;
      const r = await fetch(url, {
        ...opt, cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
          Authorization: 'Bearer ' + this.token, ...(opt.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
      if (!r.ok) {
        let detail = ''; try { detail = (await r.json()).message || ''; } catch (_) { /* 무시 */ }
        const msg = {
          401: '토큰이 올바르지 않거나 만료되었습니다.',
          403: '토큰 권한이 부족하거나 요청 한도를 넘었습니다. (Contents 읽기·쓰기 권한 필요)',
          404: '저장소를 찾을 수 없습니다. 아이디·저장소 이름·토큰의 저장소 선택을 확인하세요.',
          409: '다른 곳에서 먼저 바뀌었습니다.', 422: '다른 곳에서 먼저 바뀌었습니다.',
        }[r.status] || `GitHub 오류 ${r.status} ${detail}`;
        const e = new Error(msg); e.status = r.status; e.detail = detail; throw e;
      }
      return r.status === 204 ? null : r.json();
    }
    async check() {
      const repo = await this.req('');
      if (!repo.permissions || !repo.permissions.push) {
        const e = new Error('읽기는 되지만 쓰기 권한이 없습니다. 토큰의 Contents 권한을 "Read and write"로 바꾸세요.'); e.status = 403; throw e;
      }
      return { private: repo.private, branch: repo.default_branch, full: repo.full_name };
    }
    /** status/, memos/, config/ 의 JSON 파일을 모두 읽는다 (바뀐 파일만 새로 받음) */
    async loadAll() {
      let tree = [];
      try {
        tree = (await this.req(`/git/trees/${encodeURIComponent(this.branch)}?recursive=1`)).tree;
      } catch (e) { if (e.status !== 409 && e.status !== 404) throw e; }
      const want = tree.filter(t => t.type === 'blob' && /^(status|memos|config)\/.+\.json$/.test(t.path));
      const errors = [];
      await Promise.all(want.map(async t => {
        if (this.cache[t.path] && this.cache[t.path].sha === t.sha) return;
        try {
          const b = await this.req('/git/blobs/' + t.sha);
          this.cache[t.path] = { sha: t.sha, data: JSON.parse(b64d(b.content)) };
        } catch (e) { this.cache[t.path] = { sha: t.sha, data: null }; errors.push(`${t.path}: ${e.message}`); }
      }));
      for (const p of Object.keys(this.cache)) if (!want.some(t => t.path === p)) delete this.cache[p];
      return { files: this.cache, errors };
    }
    async getFile(path) {
      try {
        const r = await this.req(`/contents/${encPath(path)}?ref=${encodeURIComponent(this.branch)}`);
        const v = { sha: r.sha, data: JSON.parse(b64d(r.content)) };
        this.cache[path] = v; return v;
      } catch (e) { if (e.status === 404) { delete this.cache[path]; return null; } throw e; }
    }
    async put(path, data, message, sha) {
      const body = { message, content: b64e(JSON.stringify(data, null, 2) + '\n'), branch: this.branch };
      if (sha) body.sha = sha;
      const r = await this.req(`/contents/${encPath(path)}`, { method: 'PUT', body: JSON.stringify(body) });
      this.cache[path] = { sha: r.content.sha, data };
      return r;
    }
    /** 파일을 최신 상태에서 고쳐 저장한다. 그 사이 AI가 파일을 바꿨으면(충돌) 최신본을 다시 받아 한 번 더 적용한다. */
    async update(path, fn, message) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const cur = attempt === 0 && this.cache[path] ? this.cache[path] : await this.getFile(path);
        const base = cur ? JSON.parse(JSON.stringify(cur.data)) : null;
        const next = fn(base);
        if (next === undefined) return null; // 바꿀 것 없음
        try { return await this.put(path, next, message, cur && cur.sha); }
        catch (e) { if (e.status !== 409 && e.status !== 422) throw e; }
      }
      throw new Error('여러 번 시도했지만 다른 곳의 변경과 계속 겹칩니다. 잠시 후 다시 해 주세요.');
    }
    async remove(path, message) {
      const cur = this.cache[path] || await this.getFile(path);
      if (!cur) return;
      await this.req(`/contents/${encPath(path)}`, { method: 'DELETE', body: JSON.stringify({ message, sha: cur.sha, branch: this.branch }) });
      delete this.cache[path];
    }
  }
  root.GitHubStore = GitHubStore;
  if (typeof module !== 'undefined') module.exports = { GitHubStore };
})(typeof window !== 'undefined' ? window : globalThis);
