const jwt = require('jsonwebtoken');

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return secret;
}

function getExpiry() {
  return Number(process.env.JWT_EXPIRY) || 900; // 15 min default
}

/**
 * Create a short-lived JWT download token.
 * Payload is bound to a specific repo, tag, and site.
 */
function signDownloadToken({ repo, tag, siteUrl }) {
  return jwt.sign(
    { repo, tag, site_url: siteUrl },
    getSecret(),
    { expiresIn: getExpiry() }
  );
}

/**
 * Verify and decode a download token.
 * Returns the decoded payload or throws.
 */
function verifyDownloadToken(token) {
  try {
    return jwt.verify(token, getSecret());
  } catch (err) {
    const message =
      err.name === 'TokenExpiredError'
        ? 'Download token has expired'
        : 'Invalid download token';
    throw Object.assign(new Error(message), { status: 403 });
  }
}

module.exports = { signDownloadToken, verifyDownloadToken };
