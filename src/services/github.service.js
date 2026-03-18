const axios = require('axios');
const cache = require('../utils/cache');
const r2 = require('./r2.service');
const { extractMetadata } = require('./metadata.service');
const { normalizeVersion } = require('../utils/parser');
const { mdToHtml } = require('../utils/markdown');

const GITHUB_API = 'https://api.github.com';

function authHeaders() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

function hasToken() {
  return !!process.env.GITHUB_TOKEN;
}

function baseUrl(req) {
  const proto = req.get('x-forwarded-proto') || req.protocol;
  const host = req.get('x-forwarded-host') || req.get('host');
  return `${proto}://${host}`;
}

/**
 * Fetch a specific release by tag, or the latest release.
 */
async function fetchRelease(owner, repo, tag) {
  const endpoint = tag
    ? `${GITHUB_API}/repos/${owner}/${repo}/releases/tags/${tag}`
    : `${GITHUB_API}/repos/${owner}/${repo}/releases/latest`;

  const { data } = await axios.get(endpoint, {
    headers: { Accept: 'application/vnd.github+json', ...authHeaders() },
    timeout: 10_000,
  });
  return data;
}

/**
 * Ensure a release ZIP is cached in R2. If not, fetch from GitHub and upload.
 * Returns the resolved tag name.
 */
async function ensureCached(owner, repo, releaseData) {
  const resolvedTag = releaseData.tag_name;

  if (await r2.exists(owner, repo, resolvedTag)) {
    return resolvedTag;
  }

  const zipAsset = (releaseData.assets || []).find(
    (a) => a.name.endsWith('.zip') && a.content_type !== 'application/x-gzip'
  );

  let buf;
  if (hasToken() && zipAsset) {
    const assetRes = await axios.get(zipAsset.url, {
      headers: { Accept: 'application/octet-stream', ...authHeaders() },
      responseType: 'arraybuffer',
      timeout: 120_000,
    });
    buf = Buffer.from(assetRes.data);
  } else {
    const archiveUrl = zipAsset?.browser_download_url
      || `https://github.com/${owner}/${repo}/archive/refs/tags/${resolvedTag}.zip`;
    const archiveRes = await axios.get(archiveUrl, {
      responseType: 'arraybuffer',
      timeout: 120_000,
    });
    buf = Buffer.from(archiveRes.data);
  }

  await r2.upload(owner, repo, resolvedTag, buf, buf.length);
  return resolvedTag;
}

/**
 * Build a WordPress-compatible update payload.
 *
 * When R2 is enabled:
 *   - ensure the ZIP is cached in R2
 *   - return a pre-signed R2 URL as download_url (WordPress downloads directly from R2)
 * When R2 is disabled:
 *   - return our /download proxy URL as download_url
 */
async function getRelease(owner, repo, { tag, type = 'plugin', mainFile, req } = {}) {
  const cacheKey = `${owner}/${repo}:${tag || 'latest'}:${mainFile || '_auto'}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const data = await fetchRelease(owner, repo, tag);
  const version = normalizeVersion(data.tag_name || '');
  const changelog = data.body || '';
  const resolvedTag = data.tag_name;

  const meta = await extractMetadata(owner, repo, resolvedTag, mainFile);

  let downloadUrl;
  if (r2.isEnabled()) {
    await ensureCached(owner, repo, data);
    downloadUrl = await r2.getPresignedUrl(owner, repo, resolvedTag);
  } else {
    const proxyBase = baseUrl(req);
    downloadUrl = `${proxyBase}/download?repo=${owner}/${repo}&tag=${resolvedTag}`;
  }

  const slug = repo.toLowerCase();

  const result = {
    name: meta.name || repo.replace(/[-_]/g, ' '),
    slug,
    version,
    tag: resolvedTag,
    download_url: downloadUrl,
    requires: meta.requires,
    tested: meta.tested,
    requires_php: meta.requires_php,
    type,
    last_updated: data.published_at || new Date().toISOString(),
    sections: {
      description: meta.description || `${repo} – delivered via WP Update Hub.`,
      changelog: mdToHtml(changelog),
    },
  };

  cache.set(cacheKey, result);
  return result;
}

/**
 * Serve a release ZIP via the /download fallback endpoint:
 *
 * 1. R2 enabled + cached → redirect to pre-signed URL.
 * 2. R2 enabled + not cached → fetch from GitHub, upload to R2, redirect to pre-signed URL.
 * 3. R2 disabled + token → stream directly from GitHub.
 * 4. Public fallback → redirect to GitHub archive URL.
 */
async function streamReleaseZip(owner, repo, tag, res) {
  const data = await fetchRelease(owner, repo, tag);
  const resolvedTag = data.tag_name;

  // --- R2 path: ensure cached then redirect to pre-signed URL ---
  if (r2.isEnabled()) {
    await ensureCached(owner, repo, data);
    const presigned = await r2.getPresignedUrl(owner, repo, resolvedTag);
    console.log(`[download] R2 pre-signed redirect for ${owner}/${repo}@${resolvedTag}`);
    return res.redirect(302, presigned);
  }

  // --- No R2: stream from GitHub ---
  const zipAsset = (data.assets || []).find(
    (a) => a.name.endsWith('.zip') && a.content_type !== 'application/x-gzip'
  );

  if (hasToken() && zipAsset) {
    const assetRes = await axios.get(zipAsset.url, {
      headers: { Accept: 'application/octet-stream', ...authHeaders() },
      responseType: 'stream',
      timeout: 120_000,
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${repo}-${resolvedTag}.zip"`);
    const contentLength = assetRes.headers['content-length'];
    if (contentLength) res.setHeader('Content-Length', contentLength);
    assetRes.data.pipe(res);
    return;
  }

  // --- Public fallback ---
  if (zipAsset && zipAsset.browser_download_url) {
    return res.redirect(302, zipAsset.browser_download_url);
  }

  const archiveUrl = `https://github.com/${owner}/${repo}/archive/refs/tags/${resolvedTag}.zip`;
  return res.redirect(302, archiveUrl);
}

module.exports = { getRelease, streamReleaseZip };
