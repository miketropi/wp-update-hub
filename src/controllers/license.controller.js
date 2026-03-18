const { parseRepo } = require('../utils/parser');
const { verifyLicense, isLicensingEnabled } = require('../services/license.service');
const { signDownloadToken } = require('../services/token.service');

async function handleGenerateToken(req, res, next) {
  try {
    if (!isLicensingEnabled()) {
      return res.status(400).json({ error: 'License verification is not enabled' });
    }

    const { license_key, site_url, repo, tag } = req.body || {};

    if (!license_key || !site_url || !repo) {
      return res.status(400).json({
        error: 'Missing required fields: license_key, site_url, repo',
      });
    }

    const { owner, repo: repoName } = parseRepo(repo);

    const result = await verifyLicense(license_key, site_url);
    if (!result.valid) {
      return res.status(403).json({ error: result.reason });
    }

    const token = signDownloadToken({
      repo: `${owner}/${repoName}`,
      tag: tag || 'latest',
      siteUrl: site_url,
    });

    console.log(`[license] Token generated for ${owner}/${repoName} → ${site_url}`);
    res.json({ token });
  } catch (err) {
    next(err);
  }
}

module.exports = { handleGenerateToken };
