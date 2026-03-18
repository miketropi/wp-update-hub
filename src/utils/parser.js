const ALLOWED_HOSTS = (process.env.ALLOWED_DOMAINS || 'github.com')
  .split(',')
  .map((d) => d.trim().toLowerCase());

const SHORTHAND_RE = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;

/**
 * Parse and validate a GitHub repo identifier.
 * Accepts full URL (https://github.com/owner/repo) or shorthand (owner/repo).
 * Returns { owner, repo } or throws with a user-friendly message.
 */
function parseRepo(raw) {
  if (!raw || typeof raw !== 'string') {
    throw Object.assign(new Error('Missing required "repo" query parameter'), {
      status: 400,
    });
  }

  const trimmed = raw.trim();

  if (SHORTHAND_RE.test(trimmed)) {
    const [owner, repo] = trimmed.split('/');
    return { owner, repo: repo.replace(/\.git$/, '') };
  }

  let url;
  try {
    url = new URL(trimmed);
  } catch {
    throw Object.assign(
      new Error('Invalid repo format. Use "owner/repo" or a full GitHub URL.'),
      { status: 400 }
    );
  }

  if (!ALLOWED_HOSTS.includes(url.hostname.toLowerCase())) {
    throw Object.assign(
      new Error(`Domain "${url.hostname}" is not allowed`),
      { status: 400 }
    );
  }

  const parts = url.pathname.replace(/^\/|\/$/g, '').split('/');
  if (parts.length < 2 || !parts[0] || !parts[1]) {
    throw Object.assign(
      new Error('Repo URL must contain owner and repo name'),
      { status: 400 }
    );
  }

  const repo = parts[1].replace(/\.git$/, '');
  return { owner: parts[0], repo };
}

function normalizeVersion(tag) {
  return tag.replace(/^v/i, '');
}

module.exports = { parseRepo, normalizeVersion };
