function errorHandler(err, _req, res, _next) {
  if (err.isAxiosError) {
    const status = err.response?.status;
    const ghMessage = err.response?.data?.message || '';

    console.error('[GitHub API]', status, ghMessage || err.message);

    if (status === 404) {
      return res.status(404).json({ error: 'No release found for this repository' });
    }
    if (status === 403 && ghMessage.toLowerCase().includes('rate limit')) {
      return res.status(429).json({
        error: 'GitHub API rate limit exceeded. Set GITHUB_TOKEN in .env to raise the limit.',
      });
    }
    if (status === 403) {
      return res.status(403).json({ error: `GitHub denied access: ${ghMessage}` });
    }
    if (status === 401) {
      return res.status(502).json({ error: 'GitHub token is invalid or expired' });
    }

    return res.status(502).json({
      error: 'Failed to fetch data from GitHub',
      detail: ghMessage || undefined,
    });
  }

  const status = err.status || 500;
  const message = status < 500 ? err.message : 'Internal server error';
  if (status >= 500) console.error(err);

  res.status(status).json({ error: message });
}

module.exports = errorHandler;
