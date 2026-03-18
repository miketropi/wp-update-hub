const { parseRepo } = require('../utils/parser');
const { streamReleaseZip } = require('../services/github.service');

async function handleDownload(req, res, next) {
  try {
    const { repo, tag } = req.query;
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
