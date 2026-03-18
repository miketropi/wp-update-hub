const axios = require('axios');
const cache = require('../utils/cache');

const GITHUB_API = 'https://api.github.com';

const DEFAULTS = {
  requires: '5.0',
  tested: 'latest',
  requires_php: '7.4',
};

const HEADER_MAP = {
  'requires at least': 'requires',
  'tested up to': 'tested',
  'requires php': 'requires_php',
  'plugin name': 'name',
  description: 'description',
};

function authHeaders() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

function hasToken() {
  return !!process.env.GITHUB_TOKEN;
}

/**
 * Parse a WordPress plugin header block from PHP file content.
 * Looks for fields like "Plugin Name:", "Requires at least:", etc.
 * inside the first doc-block comment.
 */
function parsePluginHeader(content) {
  const headerBlock = content.match(/\/\*\*[\s\S]*?\*\//);
  if (!headerBlock) return {};

  const block = headerBlock[0];
  const result = {};

  for (const [headerKey, fieldKey] of Object.entries(HEADER_MAP)) {
    const re = new RegExp(`^\\s*\\*?\\s*${headerKey}\\s*:\\s*(.+)$`, 'im');
    const match = block.match(re);
    if (match) {
      result[fieldKey] = match[1].trim();
    }
  }

  return result;
}

/**
 * Build candidate file paths to try when main_file is not provided.
 * Convention: {repo}/{repo}.php, then {repo}.php at root.
 */
function candidatePaths(repo) {
  const slug = repo.toLowerCase();
  return [`${slug}/${slug}.php`, `${slug}.php`];
}

/**
 * Sanitize a user-supplied file path: no traversal, no absolute paths.
 */
function sanitizePath(filePath) {
  if (!filePath || typeof filePath !== 'string') return null;
  const cleaned = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleaned.includes('..') || cleaned.startsWith('/')) return null;
  return cleaned;
}

/**
 * Fetch a single file's content from GitHub.
 * Private repos use the contents API (base64); public repos use raw URL.
 */
async function fetchFileContent(owner, repo, path, ref) {
  if (hasToken()) {
    const url = `${GITHUB_API}/repos/${owner}/${repo}/contents/${path}`;
    const { data } = await axios.get(url, {
      params: { ref },
      headers: { Accept: 'application/vnd.github+json', ...authHeaders() },
      timeout: 10_000,
    });
    if (data.encoding === 'base64' && data.content) {
      return Buffer.from(data.content, 'base64').toString('utf-8');
    }
    return data.content || '';
  }

  const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path}`;
  const { data } = await axios.get(rawUrl, { timeout: 10_000 });
  return typeof data === 'string' ? data : String(data);
}

/**
 * Attempt to fetch and parse plugin metadata from GitHub.
 * Tries main_file first, then convention-based candidates.
 * Returns parsed metadata merged with defaults — always safe to spread.
 */
async function extractMetadata(owner, repo, tag, mainFile) {
  const cacheKey = `meta:${owner}/${repo}:${tag}:${mainFile || '_auto'}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const paths = [];
  const sanitized = sanitizePath(mainFile);
  if (sanitized) paths.push(sanitized);
  paths.push(...candidatePaths(repo));

  let parsed = {};
  for (const filePath of paths) {
    try {
      const content = await fetchFileContent(owner, repo, filePath, tag);
      parsed = parsePluginHeader(content);
      if (parsed.requires || parsed.tested || parsed.requires_php) {
        console.log(`[metadata] Parsed header from ${owner}/${repo}/${filePath}@${tag}`);
        break;
      }
    } catch {
      // file not found — try next candidate
    }
  }

  const result = { ...DEFAULTS, ...parsed };
  cache.set(cacheKey, result);
  return result;
}

module.exports = { extractMetadata, parsePluginHeader };
