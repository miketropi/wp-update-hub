const cache = require('../utils/cache');
const { parseRepo } = require('../utils/parser');

function getStatus(_req, res) {
  res.json(cache.status());
}

function flushAll(_req, res) {
  cache.flush();
  res.json({ message: 'Cache cleared' });
}

function invalidateOne(req, res, next) {
  try {
    const { repo } = req.query;
    const { owner, repo: repoName } = parseRepo(repo);
    const key = `${owner}/${repoName}`;
    cache.invalidate(key);
    res.json({ message: `Cache cleared for ${key}` });
  } catch (err) {
    next(err);
  }
}

module.exports = { getStatus, flushAll, invalidateOne };
