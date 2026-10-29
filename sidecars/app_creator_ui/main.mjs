import crypto from 'crypto';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || 3000);
const BIND_HOST = '127.0.0.1';
const HOST_TOKEN = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN || '';
const STANDALONE_SECRET = HOST_TOKEN ? '' : crypto.randomBytes(32).toString('hex');
const CSRF_TOKEN = crypto.randomBytes(32).toString('hex');

const DATA_DIR =
  process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR ||
  path.join(os.homedir(), '.gemini', 'app-creator-data');
const BUILTIN_TEMPLATES_DIR = path.resolve(__dirname, '..', '..', 'templates');
const MAX_BODY_BYTES = 64 * 1024;
const OWNERSHIP_MARKER = '.antigravity-app-creator.json';

const ALLOWED_LOOPBACK_HOSTS = new Set([
  `127.0.0.1:${PORT}`,
  `localhost:${PORT}`,
  `[::1]:${PORT}`,
]);

const APP_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;
const GITHUB_OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const ALLOWED_TIERS = new Set(['collaborative', 'boost', 'teamwork']);
const ALLOWED_STATUSES = new Set([
  'initialized',
  'scaffolding',
  'aligning',
  'building',
  'verifying',
  'publishing',
  'completed',
  'failed',
]);

fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });

const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const CACHE_FILE = path.join(DATA_DIR, 'catalog_cache.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const BUILTIN_LABELS = {
  'cloud-run-full-stack': 'Cloud Run Full-Stack Web App',
  'adk-multi-agent': 'ADK Multi-Agent System',
  'event-cli-worker': 'Event-Driven Service & Modern CLI',
  'simple-html': 'Simple HTML / Canvas App',
  'interactive-codelab': 'Interactive Antigravity Codelab',
};

function safeTokenEquals(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      map[k] = v;
    }
  });
  return map;
}

function hasValidGatewayToken(req) {
  if (!HOST_TOKEN) return false;
  const sidecarHeader = req.headers['x-sidecar-token'];
  return typeof sidecarHeader === 'string' && safeTokenEquals(sidecarHeader, HOST_TOKEN);
}

function hasValidStandaloneSession(req) {
  if (HOST_TOKEN) return false;
  const cookies = parseCookies(req);
  return safeTokenEquals(cookies.ag_standalone_auth || '', STANDALONE_SECRET);
}

function isAuthorizedApiRequest(req) {
  if (HOST_TOKEN) {
    // Under Antigravity Sidecar Gateway: require valid X-Sidecar-Token OR CSRF token paired with gateway session
    if (hasValidGatewayToken(req)) return true;
    const cookies = parseCookies(req);
    const csrfHeader = req.headers['x-app-creator-token'];
    return (
      safeTokenEquals(cookies.ag_gateway_session || '', HOST_TOKEN) &&
      typeof csrfHeader === 'string' &&
      safeTokenEquals(csrfHeader, CSRF_TOKEN)
    );
  }
  const csrfHeader = req.headers['x-app-creator-token'];
  return (
    hasValidStandaloneSession(req) &&
    typeof csrfHeader === 'string' &&
    safeTokenEquals(csrfHeader, CSRF_TOKEN)
  );
}

function isAllowedHostAndOrigin(req) {
  if (hasValidGatewayToken(req)) return true;

  const host = String(req.headers.host || '').toLowerCase();
  if (!ALLOWED_LOOPBACK_HOSTS.has(host)) return false;

  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' && ALLOWED_LOOPBACK_HOSTS.has(parsed.host.toLowerCase());
  } catch {
    return false;
  }
}

function isValidRepoSlug(slug) {
  if (!REPO_SLUG_RE.test(slug)) return false;
  const parts = slug.split('/');
  return parts.length === 2 && !parts.includes('.') && !parts.includes('..');
}

function isValidTemplateId(id) {
  if (typeof id !== 'string' || !id) return false;
  if (APP_NAME_RE.test(id)) return true;
  const parts = id.split('/');
  if (parts.length !== 3) return false;
  const repoSlug = `${parts[0]}/${parts[1]}`;
  return isValidRepoSlug(repoSlug) && APP_NAME_RE.test(parts[2]);
}

function normalizeRepoSlug(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
}

function execProbe(bin, args, timeout = 3500) {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: (stdout || '').trim(),
        stderr: (stderr || '').trim(),
      });
    });
  });
}

function readJson(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch {
    // Fall back to default state on malformed cache
  }
  return fallback;
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function getDefaultConfig() {
  return {
    workspaceRoot: path.join(os.homedir(), 'repos'),
    externalTemplatesRepo: '',
    defaultGithubOwner: '',
  };
}

function canonicalizeUnderHome(targetPath) {
  const homeReal = fs.realpathSync(os.homedir());
  let probe = targetPath;
  const suffixSegments = [];
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    suffixSegments.unshift(path.basename(probe));
    probe = parent;
  }
  const existingReal = fs.realpathSync(probe);
  const fullCanonical = path.resolve(existingReal, ...suffixSegments);
  if (fullCanonical === homeReal || !fullCanonical.startsWith(homeReal + path.sep)) {
    const err = new Error('Workspace root must resolve strictly inside your home directory');
    err.statusCode = 400;
    throw err;
  }
  const relSegments = path.relative(homeReal, fullCanonical).split(path.sep);
  if (relSegments.some((seg) => !seg || seg.startsWith('.'))) {
    const err = new Error('Workspace root cannot resolve through hidden dot-directories');
    err.statusCode = 400;
    throw err;
  }
  return fullCanonical;
}

function resolveSafeWorkspaceRoot(rawRoot) {
  const homeReal = fs.realpathSync(os.homedir());
  const defaultRoot = path.join(homeReal, 'repos');
  if (typeof rawRoot !== 'string' || !rawRoot.trim()) {
    return canonicalizeUnderHome(defaultRoot);
  }
  const expanded = rawRoot.trim().replace(/^~(?=$|\/|\\)/, homeReal);
  return canonicalizeUnderHome(path.resolve(expanded));
}

function discoverBuiltinTemplates() {
  if (!fs.existsSync(BUILTIN_TEMPLATES_DIR)) return [];
  return fs
    .readdirSync(BUILTIN_TEMPLATES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && APP_NAME_RE.test(entry.name))
    .map((entry) => {
      const templateDir = path.join(BUILTIN_TEMPLATES_DIR, entry.name);
      const hasInstructions = fs.existsSync(path.join(templateDir, 'INSTRUCTIONS.md'));
      return {
        id: entry.name,
        name: BUILTIN_LABELS[entry.name] || entry.name,
        source: 'built-in',
        hasInstructions,
        version: '1.1.0',
      };
    });
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        const err = new Error('Payload Too Large');
        err.statusCode = 413;
        req.destroy();
        reject(err);
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  if (!isAllowedHostAndOrigin(req)) {
    sendJson(res, 403, { error: 'Forbidden host or origin' });
    return;
  }

  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;

  try {
    if (pathname.startsWith('/api/')) {
      if (!isAuthorizedApiRequest(req)) {
        sendJson(res, 401, { error: 'Unauthorized sidecar API request' });
        return;
      }

      if (pathname === '/api/preflight' && req.method === 'GET') {
        const [gitRes, ghAuthRes, ghUserRes, ghOrgRes] = await Promise.all([
          execProbe('git', ['--version']),
          execProbe('gh', ['auth', 'status']),
          execProbe('gh', ['api', 'user', '--jq', '.login']),
          execProbe('gh', ['org', 'list']),
        ]);

        const owners = [];
        if (ghUserRes.ok && ghUserRes.stdout && GITHUB_OWNER_RE.test(ghUserRes.stdout)) {
          owners.push(ghUserRes.stdout);
        }
        if (ghOrgRes.ok && ghOrgRes.stdout) {
          ghOrgRes.stdout
            .split('\n')
            .map((line) => line.trim())
            .filter((org) => GITHUB_OWNER_RE.test(org))
            .forEach((org) => {
              if (!owners.includes(org)) owners.push(org);
            });
        }

        sendJson(res, 200, {
          git: gitRes.ok,
          gitVersion: gitRes.stdout,
          gh_auth: ghAuthRes.ok,
          owners,
        });
        return;
      }

      if (pathname === '/api/models' && req.method === 'GET') {
        sendJson(res, 200, {
          models: [
            { id: 'gemini-3.1-pro-high', label: 'Gemini 3.1 Pro (High)', quota: 'available' },
            { id: 'gemini-3.8-flash-high', label: 'Gemini 3.8 Flash (High)', quota: 'available' },
            { id: 'gemini-3.8-flash-lite', label: 'Gemini 3.8 Flash Lite', quota: 'available' },
          ],
        });
        return;
      }

      if (pathname === '/api/config' && req.method === 'GET') {
        const config = { ...getDefaultConfig(), ...readJson(CONFIG_FILE, {}) };
        sendJson(res, 200, {
          externalTemplatesRepo: config.externalTemplatesRepo || '',
          workspaceRoot: config.workspaceRoot || path.join(os.homedir(), 'repos'),
          defaultGithubOwner: config.defaultGithubOwner || '',
        });
        return;
      }

      if (pathname === '/api/config' && req.method === 'POST') {
        const incoming = await parseJsonBody(req);
        const repoSlug = normalizeRepoSlug(incoming.externalTemplatesRepo || '');
        if (repoSlug && !isValidRepoSlug(repoSlug)) {
          sendJson(res, 400, { error: 'Invalid GitHub repository slug (expected owner/repo)' });
          return;
        }

        const defaultGithubOwner = String(incoming.defaultGithubOwner || '').trim();
        if (defaultGithubOwner && !GITHUB_OWNER_RE.test(defaultGithubOwner)) {
          sendJson(res, 400, { error: 'Invalid GitHub owner/org identifier' });
          return;
        }

        const current = { ...getDefaultConfig(), ...readJson(CONFIG_FILE, {}) };
        const updated = {
          workspaceRoot: resolveSafeWorkspaceRoot(incoming.workspaceRoot || current.workspaceRoot),
          externalTemplatesRepo: repoSlug,
          defaultGithubOwner: defaultGithubOwner || current.defaultGithubOwner || '',
        };
        writeJson(CONFIG_FILE, updated);
        sendJson(res, 200, { status: 'updated', config: updated });
        return;
      }

      if (pathname === '/api/catalog' && req.method === 'GET') {
        const config = { ...getDefaultConfig(), ...readJson(CONFIG_FILE, {}) };
        const builtinTemplates = discoverBuiltinTemplates();
        const cached = readJson(CACHE_FILE, {
          catalog_version: '1.1.0',
          published_at: new Date().toISOString(),
          whats_new: [
            '[NEW] Out-of-the-box directory templates with embedded INSTRUCTIONS.md guardrails',
            '[NEW] Additive organizational GitHub template repository support',
            '[NEW] Agent-mediated Stage 7 private GitHub publishing & state sync',
          ],
          external_templates: [],
        });

        let externalTemplates = cached.external_templates || [];
        const repoSlug = normalizeRepoSlug(config.externalTemplatesRepo || '');
        if (repoSlug && isValidRepoSlug(repoSlug)) {
          const ghTree = await execProbe('gh', ['api', `repos/${repoSlug}/contents`]);
          if (ghTree.ok && ghTree.stdout) {
            try {
              const entries = JSON.parse(ghTree.stdout);
              if (Array.isArray(entries)) {
                externalTemplates = entries
                  .filter((item) => item && item.type === 'dir' && APP_NAME_RE.test(item.name))
                  .map((item) => ({
                    id: `${repoSlug}/${item.name}`,
                    name: `${item.name} (${repoSlug})`,
                    source: 'external-repo',
                    repo: repoSlug,
                    dir: item.name,
                    hasInstructions: true,
                    version: 'remote',
                  }));
                writeJson(CACHE_FILE, { ...cached, external_templates: externalTemplates });
              }
            } catch {
              // Retain cached external templates if remote response cannot be parsed
            }
          }
        } else {
          externalTemplates = [];
        }

        sendJson(res, 200, {
          catalog_version: cached.catalog_version,
          published_at: cached.published_at,
          whats_new: cached.whats_new,
          external_repo: repoSlug || null,
          templates: [...builtinTemplates, ...externalTemplates],
        });
        return;
      }

      if (pathname === '/api/sessions' && req.method === 'GET') {
        const page = Math.max(1, Number(url.searchParams.get('page') || 1));
        const pageSize = 5;
        const allSessions = readJson(SESSIONS_FILE, []).sort((a, b) =>
          String(b.updated_at || b.timestamp || '').localeCompare(
            String(a.updated_at || a.timestamp || '')
          )
        );
        const totalPages = Math.max(1, Math.ceil(allSessions.length / pageSize));
        const start = (page - 1) * pageSize;
        const paged = allSessions.slice(start, start + pageSize);

        sendJson(res, 200, {
          sessions: paged,
          page,
          totalPages,
          total: allSessions.length,
        });
        return;
      }

      if (pathname === '/api/sessions' && req.method === 'POST') {
        const payload = await parseJsonBody(req);
        const appName = String(payload.appName || '').trim();
        const targetOrg = String(payload.targetOrg || '').trim();
        const archetype = String(payload.archetype || '').trim();
        const autonomyTier = String(payload.autonomyTier || 'collaborative').trim();
        const modelEngine = String(payload.modelEngine || 'gemini-3.1-pro-high').trim();
        const status = ALLOWED_STATUSES.has(payload.status) ? payload.status : 'aligning';

        if (!APP_NAME_RE.test(appName)) {
          sendJson(res, 400, { error: 'Invalid application name' });
          return;
        }
        if (targetOrg && !GITHUB_OWNER_RE.test(targetOrg)) {
          sendJson(res, 400, { error: 'Invalid GitHub organization or owner name' });
          return;
        }
        if (!isValidTemplateId(archetype)) {
          sendJson(res, 400, { error: 'Invalid template identifier' });
          return;
        }
        if (!ALLOWED_TIERS.has(autonomyTier)) {
          sendJson(res, 400, { error: 'Invalid execution engine tier' });
          return;
        }

        const rawOpts = payload.options && typeof payload.options === 'object' ? payload.options : {};
        const cleanOptions = {
          prototypeMode: Boolean(rawOpts.prototypeMode),
          genTests: Boolean(rawOpts.genTests),
          browserAgent: Boolean(rawOpts.browserAgent),
          recordDemo: Boolean(rawOpts.recordDemo),
          publishGithub: Boolean(rawOpts.publishGithub),
        };

        const sessions = readJson(SESSIONS_FILE, []);
        const now = new Date().toISOString();
        const id =
          typeof payload.id === 'string' && /^sess_[0-9]+$/.test(payload.id)
            ? payload.id
            : `sess_${Date.now()}`;

        const record = {
          id,
          appName,
          archetype,
          targetOrg,
          modelEngine: APP_NAME_RE.test(modelEngine) ? modelEngine : 'gemini-3.1-pro-high',
          autonomyTier,
          status,
          options: cleanOptions,
          updated_at: now,
          timestamp: now,
        };

        const existingIdx = sessions.findIndex(
          (s) => s.id === record.id || s.appName === record.appName
        );
        if (existingIdx >= 0) {
          record.id = sessions[existingIdx].id;
          record.timestamp = sessions[existingIdx].timestamp || now;
          sessions[existingIdx] = record;
        } else {
          sessions.unshift(record);
        }
        writeJson(SESSIONS_FILE, sessions);
        sendJson(res, 201, { status: 'saved', session: record });
        return;
      }

      if (pathname === '/api/sessions' && req.method === 'DELETE') {
        const payload = await parseJsonBody(req);
        const sessions = readJson(SESSIONS_FILE, []);
        const target = sessions.find(
          (s) =>
            (payload.id && s.id === payload.id) ||
            (payload.appName && s.appName === payload.appName)
        );
        const remaining = sessions.filter((s) => s !== target);
        writeJson(SESSIONS_FILE, remaining);

        if (payload.deleteLocalDir && target && APP_NAME_RE.test(target.appName)) {
          const config = { ...getDefaultConfig(), ...readJson(CONFIG_FILE, {}) };
          const rootReal = resolveSafeWorkspaceRoot(config.workspaceRoot);
          if (fs.existsSync(rootReal)) {
            const candidatePath = path.resolve(rootReal, target.appName);
            if (fs.existsSync(candidatePath)) {
              const stat = fs.lstatSync(candidatePath);
              if (stat.isDirectory() && !stat.isSymbolicLink()) {
                const targetReal = fs.realpathSync(candidatePath);
                const markerPath = path.join(targetReal, OWNERSHIP_MARKER);
                if (
                  targetReal !== rootReal &&
                  path.dirname(targetReal) === rootReal &&
                  fs.existsSync(markerPath) &&
                  !fs.lstatSync(markerPath).isSymbolicLink()
                ) {
                  const marker = readJson(markerPath, {});
                  if (marker.appName === target.appName && marker.sessionId === target.id) {
                    fs.rmSync(targetReal, { recursive: true, force: true });
                  }
                }
              }
            }
          }
        }

        sendJson(res, 200, { status: 'deleted' });
        return;
      }

      sendJson(res, 404, { error: 'Unknown API route' });
      return;
    }

    // Serve /preload.js when requested in standalone mode (Antigravity Gateway intercepts /preload.js upstream)
    if (pathname === '/preload.js' && req.method === 'GET') {
      const localPreload = path.resolve(__dirname, 'preload.js');
      const body = fs.existsSync(localPreload)
        ? fs.readFileSync(localPreload, 'utf8')
        : '/* standalone mode preload stub */\n';
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(body, 'utf8');
      return;
    }

    // Explicit static asset allowlist within sidecar directory
    const STATIC_ALLOWLIST = {
      '/': { file: 'index.html', type: 'text/html; charset=utf-8', isEntry: true },
      '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8', isEntry: true },
      '/styles.css': { file: 'styles.css', type: 'text/css; charset=utf-8', isEntry: false },
    };

    const asset = STATIC_ALLOWLIST[pathname];
    if (!asset || req.method !== 'GET') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const cookiesToSet = [];
    if (asset.isEntry) {
      if (HOST_TOKEN) {
        if (!hasValidGatewayToken(req)) {
          res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Unauthorized');
          return;
        }
        cookiesToSet.push(`ag_gateway_session=${HOST_TOKEN}; HttpOnly; SameSite=Strict; Path=/`);
      } else {
        const queryToken = url.searchParams.get('token') || '';
        if (safeTokenEquals(queryToken, STANDALONE_SECRET)) {
          cookiesToSet.push(
            `ag_standalone_auth=${STANDALONE_SECRET}; HttpOnly; SameSite=Strict; Path=/`
          );
        } else if (!hasValidStandaloneSession(req)) {
          res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Unauthorized: open the authenticated startup URL from the console log.');
          return;
        }
      }
    }

    const resolvedAsset = path.resolve(__dirname, asset.file);
    if (!resolvedAsset.startsWith(__dirname + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.readFile(resolvedAsset, 'utf8', (err, content) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const body = asset.isEntry
        ? content.replace('__APP_CREATOR_SESSION_TOKEN__', CSRF_TOKEN)
        : content;
      const headers = {
        'Content-Type': asset.type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      };
      if (cookiesToSet.length > 0) {
        headers['Set-Cookie'] = cookiesToSet;
      }
      res.writeHead(200, headers);
      res.end(body, 'utf8');
    });
  } catch (err) {
    const code = err && err.statusCode ? err.statusCode : 500;
    sendJson(res, code, { error: err?.message || 'Internal sidecar error' });
  }
});

server.listen(PORT, BIND_HOST, () => {
  if (HOST_TOKEN) {
    console.log(`Antigravity App Creator sidecar listening on http://${BIND_HOST}:${PORT}`);
  } else {
    console.log(
      `Antigravity App Creator standalone UI: http://${BIND_HOST}:${PORT}/?token=${STANDALONE_SECRET}`
    );
  }
});
