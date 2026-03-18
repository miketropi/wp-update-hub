const { parseRepo } = require('../utils/parser');
const { getRelease } = require('../services/github.service');

async function handleUpdate(req, res, next) {
  try {
    const { repo, type, tag, main_file } = req.query;
    const { owner, repo: repoName } = parseRepo(repo);
    const releaseType = type === 'theme' ? 'theme' : 'plugin';

    console.log(`[update] ${owner}/${repoName} tag=${tag || 'latest'} (${releaseType})`);

    const data = await getRelease(owner, repoName, {
      tag,
      type: releaseType,
      mainFile: main_file,
      req,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}

module.exports = { handleUpdate };
