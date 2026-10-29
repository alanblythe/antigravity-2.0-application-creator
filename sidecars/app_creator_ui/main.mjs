import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  APP_NAME_RE,
  DEFAULT_WORKSPACE_ROOT,
  GITHUB_OWNER_RE,
  canonicalizeWorkspaceRoot,
  scaffoldProject,
} from '../../skills/antigravity-app-creator/scripts/scaffold.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_BIND_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

function parseBindHost(rawHost) {
  if (typeof rawHost !== 'string' || !rawHost.trim()) return '127.0.0.1';
  const normalized = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (ALLOWED_BIND_HOSTS.has(normalized)) {
    return normalized;
  }
  console.error(
    `[app-creator] Ignoring non-loopback ANTIGRAVITY_SIDECAR_HOST="${rawHost}"; binding to 127.0.0.1.`
  );
  return '127.0.0.1';
}

function parseListenPort(rawPort) {
  if (rawPort === undefined || rawPort === null || String(rawPort).trim() === '') {
    return 3000;
  }
  const str = String(rawPort).trim();
  if (!/^[0-9]+$/.test(str)) {
    console.error(
      `[app-creator] Invalid ANTIGRAVITY_SIDECAR_WEB_PORT="${rawPort}"; falling back to 3000.`
    );
    return 3000;
  }
  const port = Number.parseInt(str, 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(
      `[app-creator] Out-of-range ANTIGRAVITY_SIDECAR_WEB_PORT="${rawPort}"; falling back to 3000.`
    );
    return 3000;
  }
  return port;
}

const BIND_HOST = parseBindHost(process.env.ANTIGRAVITY_SIDECAR_HOST);
const LISTEN_PORT = parseListenPort(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT ?? process.env.PORT);
const HOST_TOKEN = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN || '';
const STANDALONE_SECRET = HOST_TOKEN ? '' : crypto.randomBytes(32).toString('hex');
const CSRF_TOKEN = crypto.randomBytes(32).toString('hex');

const DATA_DIR =
  process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR ||
  process.env.ANTIGRAVITY_APP_CREATOR_DATA_DIR ||
  path.join(os.homedir(), '.gemini', 'app-creator-data');
const BUILTIN_TEMPLATES_DIR = path.resolve(__dirname, '..', '..', 'templates');
const MAX_BODY_BYTES = 64 * 1024;
const OWNERSHIP_MARKER = '.antigravity-app-creator.json';

const CATALOG_VERSION = '1.2.0';
const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const CATALOG_WHATS_NEW = [
  '[NEW] Deterministic Stages 1–3 workspace scaffolding & Hub project registration via scaffold.mjs',
  '[NEW] Live Build Monitor polling real-time stage progression from .antigravity-app-creator.json',
  '[NEW] Native SidecarApp SDK integration with live Language Server model & quota discovery',
  '[NEW] Embedded INSTRUCTIONS.md & AGENTS.md organizational guardrails across all 5 starter templates',
  '[NEW] Additive organizational GitHub template catalog with 5-minute recursive tree cache',
];

const FALLBACK_MODELS = [
  { id: 'gemini-3.1-pro-high', label: 'Gemini 3.1 Pro (High)', quota: 'available' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash', quota: 'available' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', quota: 'available' },
];

const BUILTIN_DEFAULTS = {
  'cloud-run-full-stack': {
    name: 'Cloud Run Full-Stack Web App',
    description: 'Next.js 16 + FastAPI full-stack web service with multi-stage container build.',
    hasWebUi: true,
    defaultPort: 8080,
    defaultRuntime: 'python3.11',
    verificationMode: 'web',
  },
  'adk-multi-agent': {
    name: 'ADK Multi-Agent System',
    description: 'Google ADK coordinator and specialist sub-agents with trajectory evaluations.',
    hasWebUi: false,
    defaultPort: 8080,
    defaultRuntime: 'python3.12',
    verificationMode: 'adk',
  },
  'event-cli-worker': {
    name: 'Event-Driven CLI & Background Worker',
    description: 'Python Typer CLI, idempotent event consumer, and OpenTelemetry tracing.',
    hasWebUi: false,
    defaultPort: 8080,
    defaultRuntime: 'python3.11',
    verificationMode: 'cli',
  },
  'simple-html': {
    name: 'Zero-Build Interactive HTML5 & Canvas App',
    description: 'Zero-build single-file ESM and HTML5 Canvas starter adaptive to CSS tokens.',
    hasWebUi: true,
    defaultPort: 8080,
    defaultRuntime: 'python3.11',
    verificationMode: 'web',
  },
  'interactive-codelab': {
    name: 'Interactive TDD Codelab & Socratic Tutor',
    description: 'Hands-on Socratic exercise with claat walkthrough and intentional pytest bug.',
    hasWebUi: false,
    defaultPort: 8080,
    defaultRuntime: 'python3.11',
    verificationMode: 'codelab',
  },
};

const REPO_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const MODEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const ALLOWED_TIERS = new Set(['collaborative', 'boost', 'teamwork']);
const CANONICAL_VERIFICATION_MODES = new Set(['web', 'adk', 'cli', 'codelab']);
const ALLOWED_STATUSES = new Set([
  'initialized',
  'scaffolding',
  'stage_1_scaffold',
  'registering',
  'stage_2_register',
  'recording',
  'stage_3_record',
  'aligning',
  'stage_4_alignment',
  'stage_4_align',
  'stage_4_grill_me',
  'building',
  'stage_5_build',
  'stage_5_implementation',
  'verifying',
  'stage_6_verify',
  'stage_6_verification',
  'publishing',
  'stage_7_publish',
  'stage_7_publishing',
  'published',
  'synced',
  'completed',
  'failed',
]);

const TERMINAL_STATUSES = new Set(['completed', 'failed']);

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const ALLOWED_LOOPBACK_HOSTS = new Set([
  `127.0.0.1:${LISTEN_PORT}`,
  `localhost:${LISTEN_PORT}`,
  `[::1]:${LISTEN_PORT}`,
]);

fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });

const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const CACHE_FILE = path.join(DATA_DIR, 'catalog_cache.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const STANDALONE_PRELOAD_SHIM = `(function() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token');
  const conversationId = params.get('conversationId') || null;
  window.sidecar = {
    standalone: true,
    conversationId,
    fetch(url, options = {}) {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body !== undefined) {
        headers.set('Content-Type', 'application/json');
      }
      if (token && !headers.has('X-Sidecar-Token')) {
        headers.set('X-Sidecar-Token', token);
      }
      return fetch(url, { ...options, headers });
    },
    ui: {
      toggleAuxPane() {},
      toggleConversation() {}
    }
  };
})();
`;

let SdkResponse = null;
let sidecarApp = null;

function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function cloneFallback(fallback) {
  return structuredClone(fallback);
}

function matchesFallbackShape(parsed, fallback) {
  if (Array.isArray(fallback)) return Array.isArray(parsed);
  if (isPlainObject(fallback)) return isPlainObject(parsed);
  return typeof parsed === typeof fallback;
}

function backupCorruptFile(filePath, reason) {
  const backupPath = `${filePath}.corrupt.${Date.now()}`;
  try {
    fs.copyFileSync(filePath, backupPath);
    fs.unlinkSync(filePath);
    console.error(
      `[app-creator] Backed up corrupt state file ${filePath} -> ${backupPath} (${reason})`
    );
  } catch (err) {
    console.error(
      `[app-creator] Failed backing up corrupt state file ${filePath} (${reason}):`,
      err?.message || err
    );
  }
}

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) {
    return cloneFallback(fallback);
  }
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    console.error(`[app-creator] Failed reading ${filePath}:`, err?.message || err);
    return cloneFallback(fallback);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    backupCorruptFile(filePath, `JSON parse error: ${err?.message || 'invalid JSON'}`);
    return cloneFallback(fallback);
  }
  if (!matchesFallbackShape(parsed, fallback)) {
    backupCorruptFile(
      filePath,
      `shape mismatch (expected ${Array.isArray(fallback) ? 'array' : 'plain object'})`
    );
    return cloneFallback(fallback);
  }
  return parsed;
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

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

function isValidAppName(name) {
  return (
    typeof name === 'string' &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('..') &&
    !/\.git$/i.test(name) &&
    APP_NAME_RE.test(name)
  );
}

function isValidRepoSlug(slug) {
  if (typeof slug !== 'string') return false;
  const parts = slug.split('/');
  if (parts.length !== 2) return false;
  const [owner, repo] = parts;
  if (!GITHUB_OWNER_RE.test(owner)) return false;
  if (!REPO_NAME_RE.test(repo)) return false;
  if (repo === '.' || repo === '..' || repo.includes('..')) return false;
  return true;
}

function isValidTemplateId(id) {
  if (typeof id !== 'string' || !id) return false;
  if (isValidAppName(id)) return true;
  const parts = id.split('/');
  if (parts.length !== 3) return false;
  const repoSlug = `${parts[0]}/${parts[1]}`;
  return isValidRepoSlug(repoSlug) && isValidAppName(parts[2]);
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
    execFile(bin, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: (stdout || '').trim(),
        stderr: (stderr || '').trim(),
      });
    });
  });
}

function shellQuoteArg(value) {
  const str = String(value ?? '');
  if (/^[A-Za-z0-9._:/-]+$/.test(str)) return str;
  return `'${str.replace(/'/g, "'\\''")}'`;
}

function getDefaultWorkspaceRoot() {
  try {
    return canonicalizeWorkspaceRoot(DEFAULT_WORKSPACE_ROOT);
  } catch {
    return path.join(os.homedir(), 'repos');
  }
}

function getDefaultConfig() {
  return {
    workspaceRoot: getDefaultWorkspaceRoot(),
    externalTemplatesRepo: '',
    defaultGithubOwner: '',
  };
}

function readEffectiveConfig() {
  const defaults = getDefaultConfig();
  const stored = readJson(CONFIG_FILE, {});
  let workspaceRoot = defaults.workspaceRoot;
  if (typeof stored.workspaceRoot === 'string' && stored.workspaceRoot.trim()) {
    try {
      workspaceRoot = canonicalizeWorkspaceRoot(stored.workspaceRoot);
    } catch {
      workspaceRoot = defaults.workspaceRoot;
    }
  }
  const externalRepo = normalizeRepoSlug(
    typeof stored.externalTemplatesRepo === 'string' ? stored.externalTemplatesRepo : ''
  );
  const defaultOwner =
    typeof stored.defaultGithubOwner === 'string' ? stored.defaultGithubOwner.trim() : '';

  return {
    workspaceRoot,
    externalTemplatesRepo: isValidRepoSlug(externalRepo) ? externalRepo : '',
    defaultGithubOwner: GITHUB_OWNER_RE.test(defaultOwner) ? defaultOwner : '',
  };
}

function makeRawResponse(status, contentType, body, extraHeaders = {}) {
  const headers = { ...SECURITY_HEADERS, ...extraHeaders };
  if (SdkResponse) {
    return new SdkResponse(body, { contentType, status, headers });
  }
  return { body, contentType, status, headers };
}

function makeJsonResponse(status, payload, extraHeaders = {}) {
  return makeRawResponse(
    status,
    'application/json; charset=utf-8',
    JSON.stringify(payload),
    extraHeaders
  );
}

function renderIndexHtml() {
  const htmlPath = path.join(__dirname, 'index.html');
  const rawHtml = fs.readFileSync(htmlPath, 'utf8');
  return rawHtml.replace('__APP_CREATOR_SESSION_TOKEN__', CSRF_TOKEN);
}

function readStylesCss() {
  return fs.readFileSync(path.join(__dirname, 'styles.css'), 'utf8');
}

function discoverBuiltinTemplates() {
  if (!fs.existsSync(BUILTIN_TEMPLATES_DIR)) return [];
  return fs
    .readdirSync(BUILTIN_TEMPLATES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isValidAppName(entry.name))
    .map((entry) => {
      const templateDir = path.join(BUILTIN_TEMPLATES_DIR, entry.name);
      const hasInstructions = fs.existsSync(path.join(templateDir, 'INSTRUCTIONS.md'));
      const defaults = BUILTIN_DEFAULTS[entry.name] || {
        name: entry.name,
        description: `Built-in starter template (${entry.name})`,
        hasWebUi: true,
        defaultPort: 8080,
        defaultRuntime: 'python3.11',
        verificationMode: 'web',
      };

      let meta = {};
      const metaPath = path.join(templateDir, 'template.json');
      if (fs.existsSync(metaPath) && !fs.lstatSync(metaPath).isSymbolicLink()) {
        try {
          const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          if (isPlainObject(parsed)) {
            meta = parsed;
          }
        } catch {
          // Fall back to BUILTIN_DEFAULTS if template.json is unreadable
        }
      }

      const hasWebUi =
        typeof meta.hasWebUi === 'boolean' ? meta.hasWebUi : Boolean(defaults.hasWebUi);
      const defaultPort =
        Number.isInteger(meta.defaultPort) && meta.defaultPort >= 1024 && meta.defaultPort <= 65535
          ? meta.defaultPort
          : defaults.defaultPort;

      return {
        id: entry.name,
        name:
          (typeof meta.name === 'string' && meta.name.trim()) ||
          (typeof meta.displayName === 'string' && meta.displayName.trim()) ||
          defaults.name,
        description:
          (typeof meta.description === 'string' && meta.description.trim()) || defaults.description,
        source: 'built-in',
        hasInstructions,
        hasWebUi,
        defaultPort,
        defaultRuntime:
          (typeof meta.defaultRuntime === 'string' && meta.defaultRuntime.trim()) ||
          defaults.defaultRuntime,
        verificationMode:
          (typeof meta.verificationMode === 'string' && meta.verificationMode.trim()) ||
          defaults.verificationMode,
        version:
          (typeof meta.version === 'string' && meta.version.trim()) || CATALOG_VERSION,
      };
    });
}

function normalizeStageStatus(rawStatusOrStage) {
  if (typeof rawStatusOrStage === 'number' && Number.isInteger(rawStatusOrStage)) {
    const byNum = {
      1: 'stage_1_scaffold',
      2: 'stage_2_register',
      3: 'stage_3_record',
      4: 'stage_4_alignment',
      5: 'stage_5_implementation',
      6: 'stage_6_verification',
      7: 'stage_7_publish',
    };
    return byNum[rawStatusOrStage] || null;
  }
  if (typeof rawStatusOrStage !== 'string') return null;
  const clean = rawStatusOrStage.trim().toLowerCase();
  if (ALLOWED_STATUSES.has(clean)) return clean;
  return null;
}

function deriveStageNumber(status, publishGithub = true) {
  switch (status) {
    case 'initialized':
    case 'scaffolding':
    case 'stage_1_scaffold':
      return 1;
    case 'registering':
    case 'stage_2_register':
      return 2;
    case 'recording':
    case 'stage_3_record':
      return 3;
    case 'aligning':
    case 'stage_4_alignment':
    case 'stage_4_align':
    case 'stage_4_grill_me':
      return 4;
    case 'building':
    case 'stage_5_build':
    case 'stage_5_implementation':
      return 5;
    case 'verifying':
    case 'stage_6_verify':
    case 'stage_6_verification':
      return 6;
    case 'publishing':
    case 'stage_7_publish':
    case 'stage_7_publishing':
    case 'published':
    case 'synced':
      return 7;
    case 'completed':
      return publishGithub ? 7 : 6;
    default:
      return 4;
  }
}

function reconcileSessionsWithWorkspaces(sessions) {
  let mutated = false;
  for (const session of sessions) {
    if (!isPlainObject(session)) continue;
    const initialStageNum = deriveStageNumber(
      session.status,
      Boolean(session.options?.publishGithub)
    );
    if (session.stageNumber !== initialStageNum) {
      session.stage = initialStageNum;
      session.stageNumber = initialStageNum;
    }
    if (TERMINAL_STATUSES.has(session.status)) continue;
    if (typeof session.workspacePath !== 'string' || !session.workspacePath.trim()) continue;

    try {
      if (!fs.existsSync(session.workspacePath)) continue;
      const dirStat = fs.lstatSync(session.workspacePath);
      if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) continue;

      const markerPath = path.join(session.workspacePath, OWNERSHIP_MARKER);
      if (!fs.existsSync(markerPath) || fs.lstatSync(markerPath).isSymbolicLink()) continue;

      const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
      if (!isPlainObject(marker)) continue;
      if (marker.appName && marker.appName !== session.appName) continue;
      if (marker.sessionId && session.id && marker.sessionId !== session.id) continue;

      const candidateStatus =
        normalizeStageStatus(marker.status) || normalizeStageStatus(marker.stage);
      if (candidateStatus && candidateStatus !== session.status) {
        const nextStageNum = deriveStageNumber(
          candidateStatus,
          Boolean(session.options?.publishGithub)
        );
        session.status = candidateStatus;
        session.stage = nextStageNum;
        session.stageNumber = nextStageNum;
        const markerTs =
          typeof marker.updatedAt === 'string'
            ? marker.updatedAt
            : typeof marker.updated_at === 'string'
              ? marker.updated_at
              : '';
        const resolvedTs = markerTs || new Date().toISOString();
        session.updated_at = resolvedTs;
        session.updatedAt = resolvedTs;
        mutated = true;
      }
      if (typeof marker.githubRepoUrl === 'string' && marker.githubRepoUrl !== session.githubRepoUrl) {
        session.githubRepoUrl = marker.githubRepoUrl;
        mutated = true;
      }
    } catch {
      // Ignore transient partial writes while an agent updates the workspace marker
    }
  }
  if (mutated) {
    writeJson(SESSIONS_FILE, sessions);
  }
  return sessions;
}

function extractConversationId(res) {
  if (!res || typeof res !== 'object') return '';
  const candidates = [
    res.conversationId,
    res.cascadeId,
    res.conversation_id,
    res.cascade_id,
    res.response?.conversationId,
    res.response?.cascadeId,
    res.response?.conversation_id,
    res.response?.cascade_id,
    res.response?.newConversation?.conversationId,
    res.response?.newConversation?.cascadeId,
    res.response?.new_conversation?.conversation_id,
    res.response?.new_conversation?.cascade_id,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
}

function parseLanguageServerModels(payload) {
  if (!isPlainObject(payload)) return [];
  const rawList =
    (Array.isArray(payload.clientModelConfigs) && payload.clientModelConfigs) ||
    (Array.isArray(payload.cascadeModelConfigs) && payload.cascadeModelConfigs) ||
    (Array.isArray(payload.availableModels) && payload.availableModels) ||
    (Array.isArray(payload.models) && payload.models) ||
    [];

  const seen = new Set();
  const parsed = [];

  for (const item of rawList) {
    if (!isPlainObject(item)) continue;
    const rawId =
      item.modelOrAlias?.model ||
      item.modelOrAlias?.alias ||
      item.modelId ||
      item.id ||
      item.uid ||
      item.model ||
      item.label ||
      '';
    const id = String(rawId).trim();
    if (!id || !MODEL_ID_RE.test(id) || seen.has(id)) continue;

    const label = String(item.label || item.displayName || item.name || id).trim();
    let quota = 'available';
    const remaining = item.quotaInfo?.remainingFraction;
    if (
      item.disabled === true ||
      item.isDisabled === true ||
      item.exhausted === true ||
      item.quota === 'exhausted' ||
      remaining === 0
    ) {
      quota = 'exhausted';
    } else if (typeof remaining === 'number' && remaining > 0 && remaining <= 0.15) {
      quota = 'low';
    } else if (typeof item.quota === 'string' && item.quota.trim()) {
      quota = item.quota.trim();
    }

    seen.add(id);
    parsed.push({ id, label, quota });
  }

  return parsed;
}

// ============================================================================
// API Route Handlers
// ============================================================================

async function handlePreflight() {
  const [gitRes, ghVerRes] = await Promise.all([
    execProbe('git', ['--version']),
    execProbe('gh', ['--version']),
  ]);

  let ghAuthOk = false;
  const owners = [];

  if (ghVerRes.ok) {
    const [ghAuthRes, ghUserRes, ghOrgRes] = await Promise.all([
      execProbe('gh', ['auth', 'status']),
      execProbe('gh', ['api', 'user', '--jq', '.login']),
      execProbe('gh', ['api', 'user/orgs', '--paginate', '--jq', '.[].login'], 6000),
    ]);
    ghAuthOk = ghAuthRes.ok;

    if (ghUserRes.ok && ghUserRes.stdout) {
      const login = ghUserRes.stdout.split(/\r?\n/)[0].trim();
      if (GITHUB_OWNER_RE.test(login)) {
        owners.push(login);
      }
    }
    if (ghOrgRes.ok && ghOrgRes.stdout) {
      ghOrgRes.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((org) => GITHUB_OWNER_RE.test(org))
        .forEach((org) => {
          if (!owners.includes(org)) owners.push(org);
        });
    }
  }

  return makeJsonResponse(200, {
    git: gitRes.ok,
    gitVersion: gitRes.stdout.split(/\r?\n/)[0] || '',
    gh_installed: ghVerRes.ok,
    ghVersion: ghVerRes.stdout.split(/\r?\n/)[0] || '',
    gh_auth: ghAuthOk,
    owners,
  });
}

async function handleModels() {
  const rawAddr = process.env.ANTIGRAVITY_LS_ADDRESS || '';
  const csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN || '';

  if (rawAddr.trim() && csrfToken.trim()) {
    const trimmedAddr = rawAddr.trim().replace(/\/+$/, '');
    const baseAddr = /^https?:\/\//i.test(trimmedAddr) ? trimmedAddr : `http://${trimmedAddr}`;
    try {
      const response = await fetch(
        `${baseAddr}/exa.language_server_pb.LanguageServerService/GetAvailableModels`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Connect-Protocol-Version': '1',
            'x-codeium-csrf-token': csrfToken.trim(),
          },
          body: '{}',
          signal: AbortSignal.timeout(2500),
        }
      );
      if (response.ok) {
        const body = await response.json();
        const liveModels = parseLanguageServerModels(body);
        if (liveModels.length > 0) {
          return makeJsonResponse(200, { models: liveModels, source: 'language-server' });
        }
      }
    } catch {
      // Fall back cleanly when Language Server is unreachable or in standalone mode
    }
  }

  return makeJsonResponse(200, {
    models: FALLBACK_MODELS,
    source: 'fallback',
  });
}

async function handleGetConfig() {
  const config = readEffectiveConfig();
  return makeJsonResponse(200, config);
}

async function handlePostConfig(incomingRaw) {
  const incoming = isPlainObject(incomingRaw) ? incomingRaw : {};
  const current = readEffectiveConfig();

  let nextWorkspaceRoot = current.workspaceRoot;
  if (Object.hasOwn(incoming, 'workspaceRoot')) {
    const rawRoot = incoming.workspaceRoot === null ? '' : String(incoming.workspaceRoot);
    try {
      nextWorkspaceRoot = canonicalizeWorkspaceRoot(rawRoot.trim() || DEFAULT_WORKSPACE_ROOT);
    } catch (err) {
      return makeJsonResponse(err?.statusCode || 400, {
        error: err?.message || 'Invalid workspaceRoot path',
      });
    }
  }

  let nextExternalRepo = current.externalTemplatesRepo;
  if (Object.hasOwn(incoming, 'externalTemplatesRepo')) {
    const repoSlug = normalizeRepoSlug(String(incoming.externalTemplatesRepo ?? ''));
    if (repoSlug !== '' && !isValidRepoSlug(repoSlug)) {
      return makeJsonResponse(400, {
        error: 'Invalid GitHub repository slug (expected owner/repo)',
      });
    }
    nextExternalRepo = repoSlug;
  }

  let nextDefaultOwner = current.defaultGithubOwner;
  if (Object.hasOwn(incoming, 'defaultGithubOwner')) {
    const owner = String(incoming.defaultGithubOwner ?? '').trim();
    if (owner !== '' && !GITHUB_OWNER_RE.test(owner)) {
      return makeJsonResponse(400, {
        error: 'Invalid GitHub owner/org identifier',
      });
    }
    nextDefaultOwner = owner;
  }

  const updated = {
    workspaceRoot: nextWorkspaceRoot,
    externalTemplatesRepo: nextExternalRepo,
    defaultGithubOwner: nextDefaultOwner,
  };
  writeJson(CONFIG_FILE, updated);
  return makeJsonResponse(200, { status: 'updated', config: updated });
}

async function handleCatalog(queryRaw) {
  const query = isPlainObject(queryRaw) ? queryRaw : {};
  const forceRefresh =
    query.refresh === '1' || query.refresh === 'true' || query.refresh === true;

  const config = readEffectiveConfig();
  const builtinTemplates = discoverBuiltinTemplates();
  const repoSlug = config.externalTemplatesRepo;

  let externalTemplates = [];
  if (repoSlug && isValidRepoSlug(repoSlug)) {
    const cacheDoc = readJson(CACHE_FILE, { repos: {} });
    const reposMap = isPlainObject(cacheDoc.repos) ? cacheDoc.repos : {};
    const cachedEntry = isPlainObject(reposMap[repoSlug]) ? reposMap[repoSlug] : null;
    const isFresh =
      !forceRefresh &&
      cachedEntry &&
      Array.isArray(cachedEntry.templates) &&
      typeof cachedEntry.fetched_at === 'number' &&
      Date.now() - cachedEntry.fetched_at < CATALOG_CACHE_TTL_MS;

    if (isFresh) {
      externalTemplates = cachedEntry.templates;
    } else {
      const ghTree = await execProbe(
        'gh',
        ['api', `repos/${repoSlug}/git/trees/HEAD?recursive=1`],
        6000
      );
      if (ghTree.ok && ghTree.stdout) {
        try {
          const parsedTree = JSON.parse(ghTree.stdout);
          if (isPlainObject(parsedTree) && Array.isArray(parsedTree.tree)) {
            const dirsWithInstructions = new Set();
            const dirsWithMetadata = new Set();

            for (const node of parsedTree.tree) {
              if (!isPlainObject(node) || typeof node.path !== 'string') continue;
              if (node.type && node.type !== 'blob') continue;
              const segments = node.path.split('/');
              if (segments.length !== 2) continue;
              const [dirName, fileName] = segments;
              if (!isValidAppName(dirName)) continue;
              if (fileName === 'INSTRUCTIONS.md') {
                dirsWithInstructions.add(dirName);
              } else if (fileName === 'template.json') {
                dirsWithMetadata.add(dirName);
              }
            }

            const shortSha =
              typeof parsedTree.sha === 'string' && parsedTree.sha
                ? parsedTree.sha.slice(0, 7)
                : 'remote';

            externalTemplates = Array.from(dirsWithInstructions)
              .sort()
              .map((dirName) => {
                const hasWebUi = true;
                return {
                  id: `${repoSlug}/${dirName}`,
                  name: `${dirName} (${repoSlug})`,
                  description: `Organizational template from ${repoSlug}/${dirName}`,
                  source: 'external-repo',
                  repo: repoSlug,
                  dir: dirName,
                  hasInstructions: true,
                  hasTemplateJson: dirsWithMetadata.has(dirName),
                  hasWebUi,
                  defaultPort: 8080,
                  verificationMode: hasWebUi !== false ? 'web' : 'cli',
                  version: shortSha,
                };
              });

            reposMap[repoSlug] = {
              fetched_at: Date.now(),
              commit_sha: typeof parsedTree.sha === 'string' ? parsedTree.sha : '',
              templates: externalTemplates,
            };
            writeJson(CACHE_FILE, { repos: reposMap });
          } else if (cachedEntry && Array.isArray(cachedEntry.templates)) {
            externalTemplates = cachedEntry.templates;
          }
        } catch {
          externalTemplates =
            cachedEntry && Array.isArray(cachedEntry.templates) ? cachedEntry.templates : [];
        }
      } else {
        // Offline fallback strictly scoped to the currently configured repoSlug
        externalTemplates =
          cachedEntry && Array.isArray(cachedEntry.templates) ? cachedEntry.templates : [];
      }
    }
  }

  return makeJsonResponse(200, {
    catalog_version: CATALOG_VERSION,
    published_at: '2026-10-29T00:00:00.000Z',
    whats_new: CATALOG_WHATS_NEW,
    external_repo: repoSlug || null,
    templates: [...builtinTemplates, ...externalTemplates],
  });
}

async function handleGetSessions(queryRaw) {
  const query = isPlainObject(queryRaw) ? queryRaw : {};
  const pageSize = 5;

  const rawSessions = readJson(SESSIONS_FILE, []);
  const reconciled = reconcileSessionsWithWorkspaces(rawSessions).sort((a, b) =>
    String(b?.updated_at || b?.created_at || b?.timestamp || '').localeCompare(
      String(a?.updated_at || a?.created_at || a?.timestamp || '')
    )
  );

  const totalPages = Math.max(1, Math.ceil(reconciled.length / pageSize));
  const parsedPage = Number.parseInt(String(query.page ?? '1'), 10);
  const requestedPage = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * pageSize;
  const paged = reconciled.slice(start, start + pageSize);

  return makeJsonResponse(200, {
    sessions: paged,
    page,
    totalPages,
    total: reconciled.length,
  });
}

async function handlePostSessions(payloadRaw) {
  const payload = isPlainObject(payloadRaw) ? payloadRaw : {};
  const appName = String(payload.appName ?? '').trim();
  const archetype = String(payload.archetype ?? '').trim();
  const autonomyTier = String(payload.autonomyTier || 'collaborative').trim();
  const modelEngine = String(payload.modelEngine || 'gemini-3.1-pro-high').trim();
  const overwrite = payload.overwrite === true;

  if (!appName) {
    return makeJsonResponse(400, { error: 'Application name is required' });
  }
  if (!isValidAppName(appName)) {
    return makeJsonResponse(400, { error: 'Invalid application name' });
  }
  if (!isValidTemplateId(archetype)) {
    return makeJsonResponse(400, { error: 'Invalid template identifier' });
  }
  if (!ALLOWED_TIERS.has(autonomyTier)) {
    return makeJsonResponse(400, { error: 'Invalid execution engine tier' });
  }
  if (!MODEL_ID_RE.test(modelEngine)) {
    return makeJsonResponse(400, { error: 'Invalid model engine identifier' });
  }

  const rawOpts = isPlainObject(payload.options) ? payload.options : {};
  const cleanOptions = {
    prototypeMode: Boolean(rawOpts.prototypeMode),
    genTests: rawOpts.genTests !== undefined ? Boolean(rawOpts.genTests) : true,
    browserAgent: rawOpts.browserAgent !== undefined ? Boolean(rawOpts.browserAgent) : true,
    recordDemo: rawOpts.recordDemo !== undefined ? Boolean(rawOpts.recordDemo) : true,
    publishGithub: Boolean(rawOpts.publishGithub),
  };

  const targetOrg = cleanOptions.publishGithub ? String(payload.targetOrg ?? '').trim() : '';
  if (cleanOptions.publishGithub && !targetOrg) {
    return makeJsonResponse(400, {
      error: 'Target GitHub Org / Owner is required when GitHub publishing is enabled',
    });
  }
  if (targetOrg && !GITHUB_OWNER_RE.test(targetOrg)) {
    return makeJsonResponse(400, { error: 'Invalid GitHub organization or owner name' });
  }

  const normalizedStatus = normalizeStageStatus(payload.status) || 'stage_4_alignment';
  const sessions = readJson(SESSIONS_FILE, []);
  const existingIdx = sessions.findIndex(
    (s) => isPlainObject(s) && ((payload.id && s.id === payload.id) || s.appName === appName)
  );

  if (existingIdx >= 0 && !overwrite && !payload.id) {
    return makeJsonResponse(409, {
      error: `A build session for "${appName}" already exists.`,
      conflict: 'session_exists',
      appName,
    });
  }

  const now = new Date().toISOString();
  const prev = existingIdx >= 0 ? sessions[existingIdx] : null;
  const id =
    prev?.id ||
    (typeof payload.id === 'string' && /^sess_[A-Za-z0-9_-]{1,64}$/.test(payload.id)
      ? payload.id
      : `sess_${Date.now()}`);

  const derivedStage = deriveStageNumber(normalizedStatus, cleanOptions.publishGithub);
  const record = {
    ...(prev || {}),
    id,
    appName,
    archetype,
    targetOrg,
    workspacePath:
      typeof payload.workspacePath === 'string' && payload.workspacePath.trim()
        ? payload.workspacePath.trim()
        : prev?.workspacePath || '',
    projectId:
      typeof payload.projectId === 'string' && payload.projectId.trim()
        ? payload.projectId.trim()
        : prev?.projectId || '',
    conversationId:
      typeof payload.conversationId === 'string' && payload.conversationId.trim()
        ? payload.conversationId.trim()
        : prev?.conversationId || '',
    modelEngine,
    autonomyTier,
    options: cleanOptions,
    scaffoldMethod:
      typeof payload.scaffoldMethod === 'string' && payload.scaffoldMethod.trim()
        ? payload.scaffoldMethod.trim()
        : prev?.scaffoldMethod || 'manual',
    stage: derivedStage,
    stageNumber: derivedStage,
    status: normalizedStatus,
    created_at: prev?.created_at || prev?.timestamp || now,
    updated_at: now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    sessions[existingIdx] = record;
  } else {
    sessions.unshift(record);
  }
  writeJson(SESSIONS_FILE, sessions);
  return makeJsonResponse(201, { status: 'saved', session: record });
}

async function handleLaunch(payloadRaw) {
  const payload = isPlainObject(payloadRaw) ? payloadRaw : {};
  const appName = String(payload.appName ?? '').trim();
  const archetype = String(payload.archetype ?? '').trim();
  const autonomyTier = String(payload.autonomyTier || 'collaborative').trim();
  const modelEngine = String(payload.modelEngine || 'gemini-3.1-pro-high').trim();
  const overwrite = payload.overwrite === true;

  if (!appName) {
    return makeJsonResponse(400, { error: 'Application name is required' });
  }
  if (!isValidAppName(appName)) {
    return makeJsonResponse(400, {
      error:
        'Invalid application name (use alphanumeric, dots, underscores, or hyphens; cannot contain "..")',
    });
  }
  if (!isValidTemplateId(archetype)) {
    return makeJsonResponse(400, { error: 'Invalid template blueprint identifier' });
  }
  if (!ALLOWED_TIERS.has(autonomyTier)) {
    return makeJsonResponse(400, { error: 'Invalid execution engine tier' });
  }
  if (!MODEL_ID_RE.test(modelEngine)) {
    return makeJsonResponse(400, { error: 'Invalid model engine identifier' });
  }

  const rawOpts = isPlainObject(payload.options) ? payload.options : {};
  const isKnownHeadless = BUILTIN_DEFAULTS[archetype]?.hasWebUi === false;
  const cleanOptions = {
    prototypeMode: Boolean(rawOpts.prototypeMode),
    genTests: rawOpts.genTests !== undefined ? Boolean(rawOpts.genTests) : true,
    browserAgent: isKnownHeadless
      ? false
      : rawOpts.browserAgent !== undefined
        ? Boolean(rawOpts.browserAgent)
        : true,
    recordDemo: rawOpts.recordDemo !== undefined ? Boolean(rawOpts.recordDemo) : true,
    publishGithub: Boolean(rawOpts.publishGithub),
  };

  const targetOrg = cleanOptions.publishGithub ? String(payload.targetOrg ?? '').trim() : '';
  if (cleanOptions.publishGithub) {
    if (!targetOrg) {
      return makeJsonResponse(400, {
        error: 'Target GitHub Org / Owner is required when GitHub publishing is enabled',
      });
    }
    if (!GITHUB_OWNER_RE.test(targetOrg)) {
      return makeJsonResponse(400, {
        error: 'Invalid GitHub organization or owner handle',
      });
    }
  }

  const existingSessions = readJson(SESSIONS_FILE, []);
  const existingIdx = existingSessions.findIndex(
    (s) => isPlainObject(s) && s.appName === appName
  );
  if (existingIdx >= 0 && !overwrite) {
    return makeJsonResponse(409, {
      error: `A build session for "${appName}" already exists. Confirm overwrite or choose a unique application name.`,
      conflict: 'session_exists',
      appName,
    });
  }

  const sessionId =
    existingIdx >= 0 && typeof existingSessions[existingIdx]?.id === 'string'
      ? existingSessions[existingIdx].id
      : `sess_${Date.now()}`;

  const config = readEffectiveConfig();
  let scaffoldResult;
  try {
    scaffoldResult = await scaffoldProject({
      appName,
      archetype,
      workspaceRoot: config.workspaceRoot,
      targetOrg,
      port: payload.port,
      runtime: payload.runtime,
      sessionId,
      overwrite,
      options: cleanOptions,
      builtinTemplatesDir: BUILTIN_TEMPLATES_DIR,
    });
  } catch (err) {
    const statusCode =
      Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    return makeJsonResponse(statusCode, {
      error: err?.message || 'Workspace scaffolding failed',
      ...(statusCode === 409 ? { conflict: 'directory_exists', appName } : {}),
    });
  }

  const {
    workspacePath,
    projectId,
    scaffoldMethod,
    templateCommitSha,
    templateMeta = {},
  } = scaffoldResult;

  if (templateMeta.hasWebUi === false && cleanOptions.browserAgent) {
    cleanOptions.browserAgent = false;
    try {
      const markerPath = path.join(workspacePath, OWNERSHIP_MARKER);
      if (fs.existsSync(markerPath) && !fs.lstatSync(markerPath).isSymbolicLink()) {
        const currentMarker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
        if (isPlainObject(currentMarker)) {
          currentMarker.options = { ...cleanOptions };
          writeJson(markerPath, currentMarker);
        }
      }
    } catch {
      // Non-fatal if marker sync after external template discovery fails
    }
  }

  const rawVerificationMode =
    typeof templateMeta.verificationMode === 'string' ? templateMeta.verificationMode.trim() : '';
  const verificationMode = CANONICAL_VERIFICATION_MODES.has(rawVerificationMode)
    ? rawVerificationMode
    : templateMeta.hasWebUi === false
      ? 'cli'
      : 'web';
  const stage7Rule = cleanOptions.publishGithub
    ? `Stage 7 GitHub Publishing: ENABLED — after verification, run a secret/gitignore audit and publish a PRIVATE repository to ${targetOrg}/${appName} (--private mandatory; NEVER --public).`
    : `Stage 7 GitHub Publishing: DISABLED — local build only; do NOT create or push to any remote GitHub repository.`;

  const stageProgression = cleanOptions.publishGithub
    ? 'stage_4_alignment -> stage_5_implementation -> stage_6_verification -> stage_7_publish -> completed'
    : 'stage_4_alignment -> stage_5_implementation -> stage_6_verification -> completed';

  const prompt = [
    `Use the antigravity-app-creator workflow skill to build "${appName}" (Session ID: ${sessionId}).`,
    `Stages 1–3 (Scaffold, Hub Project Registration, and Session Record) have already completed deterministically.`,
    `Workspace Path: ${workspacePath}`,
    `Template Archetype: ${archetype} (Scaffold Method: ${scaffoldMethod}${templateCommitSha ? `, Commit: ${templateCommitSha}` : ''})`,
    `Execution Autonomy Tier: ${autonomyTier}`,
    `Prototype Mode: ${cleanOptions.prototypeMode ? 'ENABLED (local/in-memory stores & mock auth)' : 'DISABLED (production-ready interfaces)'}`,
    `Verification Mode: ${verificationMode} (Generate Automated Tests: ${cleanOptions.genTests}, Browser DOM Verification: ${cleanOptions.browserAgent}, Record Proof-of-Work Demo: ${cleanOptions.recordDemo})`,
    stage7Rule,
    `Start immediately at Stage 4 (/grill-me alignment): read ${path.join(workspacePath, 'INSTRUCTIONS.md')} and ${path.join(workspacePath, 'AGENTS.md')}, update the "stage" field in ${path.join(workspacePath, OWNERSHIP_MARKER)} as you advance (${stageProgression}), and enforce all template guardrails.`,
  ].join('\n');

  const now = new Date().toISOString();
  const prev = existingIdx >= 0 ? existingSessions[existingIdx] : null;
  const record = {
    id: sessionId,
    appName,
    archetype,
    targetOrg,
    workspacePath,
    projectId: projectId || '',
    conversationId: '',
    modelEngine,
    autonomyTier,
    options: cleanOptions,
    scaffoldMethod,
    templateCommitSha: templateCommitSha || null,
    templateMeta,
    stage: 4,
    stageNumber: 4,
    status: 'stage_4_alignment',
    created_at: prev?.created_at || prev?.timestamp || now,
    updated_at: now,
    updatedAt: now,
  };

  let launchWarning = null;
  if (sidecarApp) {
    try {
      const res = sidecarApp.startConversation(prompt, {
        model: modelEngine,
        projectId: projectId || undefined,
      });
      record.conversationId = extractConversationId(res);
    } catch (err) {
      launchWarning = err?.message || 'Failed to spawn agent conversation';
      console.error('[app-creator] sidecarApp.startConversation failed:', launchWarning);
    }
  }

  const latestSessions = readJson(SESSIONS_FILE, []);
  const upsertIdx = latestSessions.findIndex(
    (s) => isPlainObject(s) && (s.id === record.id || s.appName === record.appName)
  );
  if (upsertIdx >= 0) {
    latestSessions[upsertIdx] = record;
  } else {
    latestSessions.unshift(record);
  }
  writeJson(SESSIONS_FILE, latestSessions);

  return makeJsonResponse(201, {
    session: record,
    launched: Boolean(record.conversationId),
    standalone: !sidecarApp,
    prompt,
    ...(launchWarning ? { warning: launchWarning } : {}),
  });
}

async function handleResume(payloadRaw) {
  const payload = isPlainObject(payloadRaw) ? payloadRaw : {};
  const sessionId = String(payload.sessionId || payload.id || '').trim();
  const appNameFilter = String(payload.appName || '').trim();

  if (!sessionId && !appNameFilter) {
    return makeJsonResponse(400, { error: 'sessionId is required' });
  }

  const rawSessions = readJson(SESSIONS_FILE, []);
  const sessions = reconcileSessionsWithWorkspaces(rawSessions);
  const idx = sessions.findIndex(
    (s) =>
      isPlainObject(s) &&
      ((sessionId && s.id === sessionId) ||
        (!sessionId && appNameFilter && s.appName === appNameFilter))
  );
  if (idx < 0) {
    return makeJsonResponse(404, { error: 'Build session not found' });
  }

  const session = sessions[idx];
  const config = readEffectiveConfig();
  const workspacePath =
    typeof session.workspacePath === 'string' && session.workspacePath.trim()
      ? session.workspacePath.trim()
      : path.join(config.workspaceRoot, session.appName);

  const customPrompt = typeof payload.prompt === 'string' ? payload.prompt.trim() : '';
  const resumePrompt =
    customPrompt ||
    [
      `Resume working on "${session.appName}" in workspace "${workspacePath}" (Session ID: ${session.id}, current status: ${session.status || 'stage_4_alignment'}).`,
      `Read ${path.join(workspacePath, 'AGENTS.md')}, ${path.join(workspacePath, 'INSTRUCTIONS.md')}, and ${path.join(workspacePath, OWNERSHIP_MARKER)} before making changes, enforce all organizational guardrails, and update the "stage" field in ${path.join(workspacePath, OWNERSHIP_MARKER)} as you advance.`,
    ].join('\n');

  if (!sidecarApp) {
    const cliCommand = `cd ${shellQuoteArg(workspacePath)} && agy ${shellQuoteArg(resumePrompt)}`;
    return makeJsonResponse(200, {
      status: 'standalone',
      mode: 'standalone',
      standalone: true,
      cliCommand,
      resumePrompt,
      session,
    });
  }

  let activeConvId =
    typeof session.conversationId === 'string' ? session.conversationId.trim() : '';
  let resumeWarning = null;

  try {
    if (activeConvId) {
      await sidecarApp.sendMessage(activeConvId, resumePrompt, {
        projectId: session.projectId || undefined,
      });
    } else {
      const convRes = await sidecarApp.startConversation(resumePrompt, {
        model: session.modelEngine || 'gemini-3.1-pro-high',
        projectId: session.projectId || undefined,
      });
      const newConvId = extractConversationId(convRes);
      activeConvId = newConvId;
      if (newConvId) {
        session.conversationId = newConvId;
      }
    }
    const nowIso = new Date().toISOString();
    session.updatedAt = nowIso;
    session.updated_at = nowIso;
    sessions[idx] = session;
    writeJson(SESSIONS_FILE, sessions);
  } catch (err) {
    resumeWarning = err?.message || 'Failed resuming agent conversation';
    console.error('[app-creator] handleResume error:', resumeWarning);
    return makeJsonResponse(502, {
      error: resumeWarning,
      mode: 'sidecar',
      session,
    });
  }

  return makeJsonResponse(200, {
    status: 'resumed',
    conversationId: activeConvId,
    mode: 'sidecar',
    standalone: false,
    resumePrompt,
    session,
  });
}

async function handleSync(payloadRaw) {
  const payload = isPlainObject(payloadRaw) ? payloadRaw : {};
  const sessionId = String(payload.sessionId || payload.id || '').trim();
  const appNameFilter = String(payload.appName || '').trim();

  if (!sessionId && !appNameFilter) {
    return makeJsonResponse(400, { error: 'sessionId is required' });
  }

  const sessions = readJson(SESSIONS_FILE, []);
  const idx = sessions.findIndex(
    (s) =>
      isPlainObject(s) &&
      ((sessionId && s.id === sessionId) || (!sessionId && appNameFilter && s.appName === appNameFilter))
  );
  if (idx < 0) {
    return makeJsonResponse(404, { error: 'Build session not found' });
  }

  const session = sessions[idx];
  const targetOrg = String(session.targetOrg || '').trim();
  if (!targetOrg || !GITHUB_OWNER_RE.test(targetOrg)) {
    return makeJsonResponse(400, {
      error: 'Session is local-only (no Target GitHub Org/Owner configured)',
    });
  }

  const config = readEffectiveConfig();
  const workspacePath =
    typeof session.workspacePath === 'string' && session.workspacePath.trim()
      ? session.workspacePath.trim()
      : path.join(config.workspaceRoot, session.appName);
  const repoSlug = `${targetOrg}/${session.appName}`;

  const syncPrompt = [
    `Synchronize workspace "${workspacePath}" to the PRIVATE GitHub repository "${repoSlug}".`,
    `1. Change into "${workspacePath}" and run git status and git diff to inspect all modifications.`,
    `2. Run a secret and artifact check: verify .gitignore excludes .env, credentials, API keys, .antigravity-app-creator.json, node_modules, and .venv.`,
    `3. Stage and commit any intended changes with a concise commit message focused on "why".`,
    `4. Ensure remote "origin" targets ${repoSlug} (if not yet published, create strictly as PRIVATE via: gh repo create "${repoSlug}" --private --source . --remote origin --push — NEVER --public), then push cleanly to origin.`,
  ].join('\n');

  let conversationId = session.conversationId || '';
  let dispatched = false;
  let syncWarning = null;

  if (sidecarApp) {
    try {
      if (conversationId) {
        sidecarApp.sendMessage(conversationId, syncPrompt, {
          projectId: session.projectId || undefined,
        });
        dispatched = true;
      } else {
        const res = sidecarApp.startConversation(syncPrompt, {
          model: session.modelEngine || 'gemini-3.1-pro-high',
          projectId: session.projectId || undefined,
        });
        conversationId = extractConversationId(res);
        if (conversationId) {
          session.conversationId = conversationId;
        }
        dispatched = Boolean(conversationId);
      }
      session.updated_at = new Date().toISOString();
      sessions[idx] = session;
      writeJson(SESSIONS_FILE, sessions);
    } catch (err) {
      syncWarning = err?.message || 'Failed dispatching sync message to agent';
      console.error('[app-creator] handleSync error:', syncWarning);
    }
  }

  return makeJsonResponse(200, {
    status: 'sync_requested',
    sessionId: session.id,
    conversationId,
    dispatched,
    standalone: !sidecarApp,
    prompt: syncPrompt,
    ...(syncWarning ? { warning: syncWarning } : {}),
  });
}

async function handleDeleteSession(payloadRaw) {
  const payload = isPlainObject(payloadRaw) ? payloadRaw : {};
  const idFilter = typeof payload.id === 'string' ? payload.id.trim() : '';
  const appFilter = typeof payload.appName === 'string' ? payload.appName.trim() : '';

  if (!idFilter && !appFilter) {
    return makeJsonResponse(400, { error: 'Session id or appName is required' });
  }

  const sessions = readJson(SESSIONS_FILE, []);
  const target = sessions.find(
    (s) =>
      isPlainObject(s) &&
      ((idFilter && s.id === idFilter) || (!idFilter && appFilter && s.appName === appFilter))
  );

  if (!target) {
    return makeJsonResponse(404, { error: 'Session not found' });
  }

  const remaining = sessions.filter((s) => s !== target);
  writeJson(SESSIONS_FILE, remaining);

  let localDirDeleted = false;
  let cleanupSkippedReason = null;
  const shouldDeleteLocalDir = payload.deleteLocalDir === true || payload.deleteFiles === true;

  if (shouldDeleteLocalDir) {
    if (!isValidAppName(target.appName)) {
      cleanupSkippedReason = 'Invalid application name on session record';
    } else {
      const config = readEffectiveConfig();
      const workspaceRootResolved = path.resolve(config.workspaceRoot);
      const workspaceRootReal = fs.existsSync(workspaceRootResolved)
        ? fs.realpathSync(workspaceRootResolved)
        : workspaceRootResolved;
      const rawCandidate =
        typeof target.workspacePath === 'string' && target.workspacePath.trim()
          ? target.workspacePath.trim()
          : path.resolve(config.workspaceRoot, target.appName);

      try {
        const homeReal = fs.realpathSync(os.homedir());
        const candidateResolved = path.resolve(rawCandidate);
        if (!fs.existsSync(candidateResolved)) {
          cleanupSkippedReason = 'Workspace directory no longer exists on disk';
        } else {
          const stat = fs.lstatSync(candidateResolved);
          if (stat.isSymbolicLink() || !stat.isDirectory()) {
            cleanupSkippedReason = 'Target workspace path is a symbolic link or non-directory';
          } else {
            const targetReal = fs.realpathSync(candidateResolved);
            const parentReal = path.dirname(targetReal);
            if (
              targetReal === homeReal ||
              parentReal === homeReal ||
              !targetReal.startsWith(homeReal + path.sep)
            ) {
              cleanupSkippedReason =
                'Workspace path failed home-directory containment check; preserved for safety';
            } else if (
              parentReal !== workspaceRootReal ||
              !targetReal.startsWith(workspaceRootReal + path.sep)
            ) {
              cleanupSkippedReason =
                'Workspace path is outside configured workspaceRoot; directory preserved';
            } else {
              // Validate parent directory satisfies workspace root containment rules
              canonicalizeWorkspaceRoot(parentReal);
              const markerPath = path.join(targetReal, OWNERSHIP_MARKER);
              if (!fs.existsSync(markerPath)) {
                cleanupSkippedReason =
                  'Missing .antigravity-app-creator.json ownership marker; directory preserved';
              } else if (fs.lstatSync(markerPath).isSymbolicLink()) {
                cleanupSkippedReason = 'Ownership marker is a symbolic link; directory preserved';
              } else {
                let marker = null;
                try {
                  marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
                } catch {
                  marker = null;
                }
                if (!isPlainObject(marker)) {
                  cleanupSkippedReason = 'Unreadable ownership marker; directory preserved';
                } else if (marker.appName !== target.appName) {
                  cleanupSkippedReason =
                    'Ownership marker appName mismatch; directory preserved';
                } else if (marker.sessionId && target.id && marker.sessionId !== target.id) {
                  cleanupSkippedReason =
                    'Ownership marker sessionId mismatch; directory preserved';
                } else {
                  fs.rmSync(targetReal, { recursive: true, force: true });
                  localDirDeleted = true;
                }
              }
            }
          }
        }
      } catch (err) {
        cleanupSkippedReason = err?.message || 'Failed validating workspace directory for deletion';
      }
    }
  }

  return makeJsonResponse(200, {
    status: 'deleted',
    id: target.id,
    appName: target.appName,
    localDirDeleted,
    deletedFiles: localDirDeleted,
    cleanupSkippedReason,
  });
}

// ============================================================================
// Standalone Loopback HTTP Server & SidecarApp Dual-Mode Bootstrap
// ============================================================================

const API_ROUTE_TABLE = {
  '/api/preflight': { GET: handlePreflight },
  '/api/models': { GET: handleModels },
  '/api/config': { GET: handleGetConfig, POST: handlePostConfig },
  '/api/catalog': { GET: handleCatalog },
  '/api/sessions': {
    GET: handleGetSessions,
    POST: handlePostSessions,
    DELETE: handleDeleteSession,
  },
  '/api/sessions/delete': { POST: handleDeleteSession },
  '/api/launch': { POST: handleLaunch },
  '/api/resume': { POST: handleResume },
  '/api/sync': { POST: handleSync },
};

function hasValidGatewayToken(req, url) {
  if (!HOST_TOKEN) return false;
  const headerToken = req.headers['x-sidecar-token'];
  if (typeof headerToken === 'string' && safeTokenEquals(headerToken, HOST_TOKEN)) {
    return true;
  }
  const queryToken = url.searchParams.get('token');
  return typeof queryToken === 'string' && safeTokenEquals(queryToken, HOST_TOKEN);
}

function hasValidStandaloneToken(req, url) {
  if (HOST_TOKEN || !STANDALONE_SECRET) return false;
  const candidates = [
    url.searchParams.get('token'),
    req.headers['x-sidecar-token'],
    req.headers['x-app-creator-token'],
  ];
  return candidates.some((c) => typeof c === 'string' && safeTokenEquals(c, STANDALONE_SECRET));
}

function hasValidStandaloneSession(req) {
  if (HOST_TOKEN || !STANDALONE_SECRET) return false;
  const cookies = parseCookies(req);
  return safeTokenEquals(cookies.ag_standalone_auth || '', STANDALONE_SECRET);
}

function isAuthorizedStandaloneApiRequest(req, url) {
  if (HOST_TOKEN) {
    if (hasValidGatewayToken(req, url)) return true;
    const cookies = parseCookies(req);
    const csrfHeader = req.headers['x-app-creator-token'];
    return (
      safeTokenEquals(cookies.ag_gateway_session || '', HOST_TOKEN) &&
      typeof csrfHeader === 'string' &&
      safeTokenEquals(csrfHeader, CSRF_TOKEN)
    );
  }
  if (hasValidStandaloneToken(req, url)) return true;
  const csrfHeader = req.headers['x-app-creator-token'];
  return (
    hasValidStandaloneSession(req) &&
    typeof csrfHeader === 'string' &&
    safeTokenEquals(csrfHeader, CSRF_TOKEN)
  );
}

function isLoopbackHostname(hostname) {
  const clean = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return clean === '127.0.0.1' || clean === 'localhost' || clean === '::1';
}

function isAllowedHostAndOrigin(req, url) {
  const gatewayAuthed = hasValidGatewayToken(req, url);
  const hostHeader = String(req.headers.host || '').toLowerCase();

  if (gatewayAuthed) {
    const hostOnly = hostHeader.replace(/:\d+$/, '');
    if (!isLoopbackHostname(hostOnly)) return false;
  } else if (!ALLOWED_LOOPBACK_HOSTS.has(hostHeader)) {
    return false;
  }

  const origin = req.headers.origin;
  if (origin !== undefined) {
    if (!origin || origin === 'null') return false;
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      if (gatewayAuthed) {
        return isLoopbackHostname(parsed.hostname);
      }
      return parsed.protocol === 'http:' && ALLOWED_LOOPBACK_HOSTS.has(parsed.host.toLowerCase());
    } catch {
      return false;
    }
  }

  return true;
}

function parseBoundedJsonBody(req, res) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let bytes = 0;
    let abortedForSize = false;

    req.on('data', (chunk) => {
      if (abortedForSize) return;
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        abortedForSize = true;
        req.resume();
        const body = JSON.stringify({ error: 'Payload Too Large (max 64 KiB)' });
        res.writeHead(413, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(body),
          Connection: 'close',
          ...SECURITY_HEADERS,
        });
        res.end(body, () => {
          setImmediate(() => {
            if (req.socket && !req.socket.destroyed) {
              req.socket.destroy();
            }
          });
        });
        const err = new Error('Payload Too Large');
        err.statusCode = 413;
        err.alreadySent = true;
        reject(err);
        return;
      }
      raw += chunk.toString('utf8');
    });

    req.on('end', () => {
      if (abortedForSize) return;
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!isPlainObject(parsed)) {
          const err = new Error('JSON request body must be an object');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch (err) {
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (!abortedForSize) reject(err);
    });
  });
}

function sendNormalizedResponse(res, norm, extraHeaders = {}) {
  const status = norm?.status || 200;
  const contentType = norm?.contentType || 'application/json; charset=utf-8';
  const body =
    typeof norm?.body === 'string' || Buffer.isBuffer(norm?.body)
      ? norm.body
      : JSON.stringify(norm ?? {});
  res.writeHead(status, {
    'Content-Type': contentType,
    ...(norm?.headers || SECURITY_HEADERS),
    ...extraHeaders,
  });
  res.end(body);
}

function registerGracefulShutdown(closeFn) {
  let shuttingDown = false;
  const handleSignal = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceTimer = setTimeout(() => process.exit(0), 3000);
    forceTimer.unref();
    Promise.resolve(closeFn(signal))
      .catch(() => {})
      .finally(() => process.exit(0));
  };
  process.once('SIGTERM', () => handleSignal('SIGTERM'));
  process.once('SIGINT', () => handleSignal('SIGINT'));
}

async function startSidecarSdkMode() {
  sidecarApp.page('/', () => renderIndexHtml());
  sidecarApp.page('/index.html', () => renderIndexHtml());
  sidecarApp.api(
    '/styles.css',
    () => makeRawResponse(200, 'text/css; charset=utf-8', readStylesCss()),
    'GET'
  );

  for (const [routePath, methods] of Object.entries(API_ROUTE_TABLE)) {
    for (const [method, handler] of Object.entries(methods)) {
      sidecarApp.api(routePath, (data) => handler(data), method);
    }
  }

  registerGracefulShutdown(() => sidecarApp.close());
  await sidecarApp.run();
}

function startStandaloneServer() {
  const STATIC_ROUTES = {
    '/': { render: () => renderIndexHtml(), type: 'text/html; charset=utf-8', isEntry: true },
    '/index.html': {
      render: () => renderIndexHtml(),
      type: 'text/html; charset=utf-8',
      isEntry: true,
    },
    '/styles.css': { render: () => readStylesCss(), type: 'text/css; charset=utf-8', isEntry: false },
    '/preload.js': {
      render: () => STANDALONE_PRELOAD_SHIM,
      type: 'application/javascript; charset=utf-8',
      isEntry: false,
    },
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://127.0.0.1:${LISTEN_PORT || 3000}`);
    const pathname = url.pathname;

    if (!isAllowedHostAndOrigin(req, url)) {
      sendNormalizedResponse(res, makeJsonResponse(403, { error: 'Forbidden host or origin' }));
      return;
    }

    try {
      if (pathname === '/api' || pathname.startsWith('/api/')) {
        if (!isAuthorizedStandaloneApiRequest(req, url)) {
          sendNormalizedResponse(
            res,
            makeJsonResponse(401, { error: 'Unauthorized sidecar API request' })
          );
          return;
        }

        const routeMethods = API_ROUTE_TABLE[pathname];
        if (!routeMethods) {
          sendNormalizedResponse(res, makeJsonResponse(404, { error: 'Unknown API route' }));
          return;
        }

        const handler = routeMethods[req.method];
        if (!handler) {
          sendNormalizedResponse(
            res,
            makeJsonResponse(
              405,
              { error: 'Method Not Allowed' },
              { Allow: Object.keys(routeMethods).join(', ') }
            )
          );
          return;
        }

        const data = {};
        for (const [k, v] of url.searchParams.entries()) {
          if (k.toLowerCase() !== 'token') {
            data[k] = v;
          }
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          const bodyData = await parseBoundedJsonBody(req, res);
          Object.assign(data, bodyData);
        }

        const result = await handler(data);
        sendNormalizedResponse(res, result);
        return;
      }

      const asset = STATIC_ROUTES[pathname];
      if (!asset) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
        res.end('Not found');
        return;
      }

      if (req.method !== 'GET') {
        sendNormalizedResponse(
          res,
          makeJsonResponse(405, { error: 'Method Not Allowed' }, { Allow: 'GET' })
        );
        return;
      }

      const cookiesToSet = [];
      if (asset.isEntry) {
        if (HOST_TOKEN) {
          const cookies = parseCookies(req);
          if (hasValidGatewayToken(req, url)) {
            cookiesToSet.push(
              `ag_gateway_session=${HOST_TOKEN}; HttpOnly; SameSite=Lax; Path=/`
            );
          } else if (!safeTokenEquals(cookies.ag_gateway_session || '', HOST_TOKEN)) {
            res.writeHead(401, {
              'Content-Type': 'text/plain; charset=utf-8',
              ...SECURITY_HEADERS,
            });
            res.end('Unauthorized');
            return;
          }
        } else if (hasValidStandaloneToken(req, url)) {
          cookiesToSet.push(
            `ag_standalone_auth=${STANDALONE_SECRET}; HttpOnly; SameSite=Lax; Path=/`
          );
        } else if (!hasValidStandaloneSession(req)) {
          res.writeHead(401, {
            'Content-Type': 'text/plain; charset=utf-8',
            ...SECURITY_HEADERS,
          });
          res.end('Unauthorized: open the authenticated startup URL from the console log.');
          return;
        }
      }

      const content = asset.render();
      const extraHeaders = cookiesToSet.length > 0 ? { 'Set-Cookie': cookiesToSet } : {};
      sendNormalizedResponse(res, makeRawResponse(200, asset.type, content), extraHeaders);
    } catch (err) {
      if (err?.alreadySent || res.headersSent) return;
      const code =
        Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      sendNormalizedResponse(
        res,
        makeJsonResponse(code, { error: err?.message || 'Internal sidecar error' })
      );
    }
  });

  registerGracefulShutdown(
    () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      })
  );

  server.listen(LISTEN_PORT, BIND_HOST, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : LISTEN_PORT;
    ALLOWED_LOOPBACK_HOSTS.clear();
    ALLOWED_LOOPBACK_HOSTS.add(`127.0.0.1:${actualPort}`);
    ALLOWED_LOOPBACK_HOSTS.add(`localhost:${actualPort}`);
    ALLOWED_LOOPBACK_HOSTS.add(`[::1]:${actualPort}`);

    const urlHost = BIND_HOST === '::1' ? '[::1]' : BIND_HOST;
    if (HOST_TOKEN) {
      console.log(`Antigravity App Creator sidecar listening on http://${urlHost}:${actualPort}`);
    } else {
      console.log(
        `Antigravity App Creator standalone UI: http://${urlHost}:${actualPort}/?token=${STANDALONE_SECRET}`
      );
    }
  });
}

if (
  process.env.ANTIGRAVITY_LS_ADDRESS &&
  process.env.ANTIGRAVITY_CSRF_TOKEN &&
  process.env.ANTIGRAVITY_SIDECAR_WEB_PORT
) {
  try {
    const sdk = await import('sidecar_sdk');
    SdkResponse = sdk.Response;
    sidecarApp = new sdk.SidecarApp();
  } catch (err) {
    console.error(
      '[app-creator] sidecar_sdk module unavailable; starting standalone loopback server:',
      err?.message || err
    );
    sidecarApp = null;
  }
}

if (sidecarApp) {
  await startSidecarSdkMode();
} else {
  startStandaloneServer();
}
