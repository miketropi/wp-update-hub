const { parseRepo } = require('../utils/parser');
const { getRelease } = require('../services/github.service');
const { isLicensingEnabled, verifyLicense } = require('../services/license.service');
const { signDownloadToken } = require('../services/token.service');

function baseUrl(req) {
  const proto = req.get('x-forwarded-proto') || req.protocol;
  const host = req.get('x-forwarded-host') || req.get('host');
  return `${proto}://${host}`;
}

async function handleUpdate(req, res, next) {
  try {
    const { repo, type, tag, main_file, license_key, site_url } = req.query;
    const { owner, repo: repoName } = parseRepo(repo);
    const releaseType = type === 'theme' ? 'theme' : 'plugin';

    console.log(`[update] ${owner}/${repoName} tag=${tag || 'latest'} (${releaseType})`);

    const cached = await getRelease(owner, repoName, {
      tag,
      type: releaseType,
      mainFile: main_file,
      req,
    });

    const data = { ...cached, sections: { ...cached.sections } };

    if (isLicensingEnabled()) {
      if (!license_key || !site_url) {
        delete data.download_url;
        data.license_required = true;
        return res.json(data);
      }

      const result = await verifyLicense(license_key, site_url);
      if (!result.valid) {
        delete data.download_url;
        data.license_required = true;
        data.license_error = result.reason;
        return res.json(data);
      }

      const token = signDownloadToken({
        repo: `${owner}/${repoName}`,
        tag: data.tag || tag || 'latest',
        siteUrl: site_url,
      });

      data.download_url = `${baseUrl(req)}/download?token=${token}`;
    }

    res.json(data);
  } catch (err) {
    next(err);
  }
}

module.exports = { handleUpdate };
