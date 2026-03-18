const { parseRepo } = require('../utils/parser');
const { streamReleaseZip } = require('../services/github.service');
const { isLicensingEnabled } = require('../services/license.service');
const { verifyDownloadToken } = require('../services/token.service');

async function handleDownload(req, res, next) {
  try {
    const { token, repo, tag } = req.query;

    if (isLicensingEnabled()) {
      if (!token) {
        return res.status(403).json({ error: 'Missing download token' });
      }

      const payload = verifyDownloadToken(token);
      const { owner, repo: repoName } = parseRepo(payload.repo);

      console.log(`[download] licensed: ${owner}/${repoName} tag=${payload.tag} site=${payload.site_url}`);

      await streamReleaseZip(owner, repoName, payload.tag, res);
      return;
    }

    // Unlicensed mode — original behaviour
    const { owner, repo: repoName } = parseRepo(repo);

    if (!tag) {
      return res.status(400).json({ error: 'Missing required "tag" query parameter' });
    }

    console.log(`[download] ${owner}/${repoName} tag=${tag}`);

    await streamReleaseZip(owner, repoName, tag, res);
  } catch (err) {
    next(err);
  }
}

module.exports = { handleDownload };
