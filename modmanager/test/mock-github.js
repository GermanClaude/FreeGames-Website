'use strict';
// Ein winziger Nachbau der GitHub-Teile, die AIs Wet Dream benutzt – nur zum Testen (lokal, ohne Internet).
// Token „gut-token“ = Besitzer mit Schreibrecht, „lese-token“ = ohne Schreibrecht, alles andere = ungültig.
const http = require('http');
const crypto = require('crypto');

function starteMock({ port = 0 } = {}) {
  const zustand = { katalog: null, katalogSha: null, releases: new Map(), dateien: new Map(), naechsteId: 100, anfragen: [] };
  let basis = '';

  const json = (res, code, daten) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(daten)); };
  const body = (req) => new Promise((resolve) => { const t = []; req.on('data', (c) => t.push(c)); req.on('end', () => resolve(Buffer.concat(t))); });
  const token = (req) => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const p = decodeURIComponent(u.pathname);
    zustand.anfragen.push(`${req.method} ${p}`);
    let m;

    // ----- öffentlich: raw + Downloads -----
    if (req.method === 'GET' && (m = p.match(/^\/raw\/([^/]+)\/([^/]+)\/main\/katalog\.json$/))) {
      if (!zustand.katalog) return json(res, 404, { message: 'Not Found' });
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      return res.end(zustand.katalog);
    }
    if (req.method === 'GET' && (m = p.match(/^\/dl\/([^/]+)\/([^/]+)$/))) {
      const d = zustand.dateien.get(`${m[1]}/${m[2]}`);
      if (!d) return json(res, 404, { message: 'Not Found' });
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': d.length });
      return res.end(d);
    }

    // ----- API (mit Token) -----
    const t = token(req);
    if (!['gut-token', 'lese-token'].includes(t)) return json(res, 401, { message: 'Bad credentials' });
    const schreiben = t === 'gut-token';

    if (req.method === 'GET' && p === '/api/user') return json(res, 200, { login: schreiben ? 'GermanClaude' : 'Fremder' });
    if (req.method === 'GET' && (m = p.match(/^\/api\/repos\/([^/]+)\/([^/]+)$/))) return json(res, 200, { full_name: `${m[1]}/${m[2]}`, private: false, permissions: { push: schreiben, pull: true } });

    if ((m = p.match(/^\/api\/repos\/[^/]+\/[^/]+\/contents\/katalog\.json$/))) {
      if (req.method === 'GET') {
        if (!zustand.katalog) return json(res, 404, { message: 'Not Found' });
        return json(res, 200, { sha: zustand.katalogSha, content: Buffer.from(zustand.katalog).toString('base64') });
      }
      if (req.method === 'PUT') {
        if (!schreiben) return json(res, 403, { message: 'Resource not accessible by personal access token' });
        const b = JSON.parse((await body(req)).toString());
        if ((b.sha || null) !== zustand.katalogSha) return json(res, 409, { message: 'sha does not match' });
        zustand.katalog = Buffer.from(b.content, 'base64').toString('utf8');
        zustand.katalogSha = crypto.createHash('sha1').update(zustand.katalog).digest('hex');
        return json(res, 200, { content: { sha: zustand.katalogSha } });
      }
    }

    if (req.method === 'GET' && (m = p.match(/^\/api\/repos\/[^/]+\/[^/]+\/releases\/tags\/(.+)$/))) {
      const r = [...zustand.releases.values()].find((x) => x.tag_name === m[1]);
      return r ? json(res, 200, r) : json(res, 404, { message: 'Not Found' });
    }
    if (req.method === 'POST' && p.match(/^\/api\/repos\/[^/]+\/[^/]+\/releases$/)) {
      if (!schreiben) return json(res, 403, { message: 'Forbidden' });
      if (!zustand.katalog) return json(res, 422, { message: 'Repository is empty.' });
      const b = JSON.parse((await body(req)).toString());
      if ([...zustand.releases.values()].some((x) => x.tag_name === b.tag_name)) return json(res, 422, { message: 'already_exists' });
      const r = { id: zustand.naechsteId++, tag_name: b.tag_name, name: b.name, make_latest: b.make_latest, assets: [] };
      zustand.releases.set(r.id, r);
      return json(res, 201, r);
    }
    if (req.method === 'DELETE' && (m = p.match(/^\/api\/repos\/[^/]+\/[^/]+\/releases\/(\d+)$/))) {
      const r = zustand.releases.get(Number(m[1]));
      if (!r) return json(res, 404, { message: 'Not Found' });
      for (const a of r.assets) zustand.dateien.delete(`${r.tag_name}/${a}`);
      zustand.releases.delete(r.id);
      res.writeHead(204); return res.end();
    }
    if (req.method === 'DELETE' && p.match(/^\/api\/repos\/[^/]+\/[^/]+\/git\/refs\/tags\//)) { res.writeHead(204); return res.end(); }

    if (req.method === 'POST' && (m = p.match(/^\/up\/repos\/[^/]+\/[^/]+\/releases\/(\d+)\/assets$/))) {
      if (!schreiben) return json(res, 403, { message: 'Forbidden' });
      const r = zustand.releases.get(Number(m[1]));
      if (!r) return json(res, 404, { message: 'Not Found' });
      const name = u.searchParams.get('name');
      const daten = await body(req);
      if (Number(req.headers['content-length']) !== daten.length) return json(res, 400, { message: 'length mismatch' });
      zustand.dateien.set(`${r.tag_name}/${name}`, daten);
      r.assets.push(name);
      return json(res, 201, { name, size: daten.length, browser_download_url: `${basis}/dl/${encodeURIComponent(r.tag_name)}/${encodeURIComponent(name)}` });
    }

    json(res, 404, { message: `Mock kennt ${req.method} ${p} nicht` });
  });

  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => {
    basis = `http://127.0.0.1:${server.address().port}`;
    resolve({
      server, zustand, basis, host: `127.0.0.1:${server.address().port}`,
      env: { AWD_OWNER: 'GermanClaude', AWD_REPO: 'AIs-Wet-Dream-Mods', AWD_API: `${basis}/api`, AWD_UPLOADS: `${basis}/up`, AWD_RAW: `${basis}/raw`, AWD_DOWNLOAD_HOSTS: `127.0.0.1:${server.address().port}` },
      stop: () => new Promise((r) => server.close(r)),
    });
  }));
}

module.exports = { starteMock };

if (require.main === module) {
  starteMock({ port: Number(process.env.PORT) || 4567 }).then((m) => console.log(`Mock-GitHub läuft auf ${m.basis}\n${Object.entries(m.env).map(([k, v]) => `${k}=${v}`).join('\n')}`));
}
