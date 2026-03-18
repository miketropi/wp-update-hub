/**
 * License verification service.
 *
 * Current implementation: static whitelist from LICENSE_KEYS env var.
 * Replace verifyLicense() with a database/API lookup for production use.
 */

function isLicensingEnabled() {
  return process.env.LICENSE_ENABLED === 'true';
}

function loadKeys() {
  const raw = process.env.LICENSE_KEYS || '';
  return new Set(
    raw
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
  );
}

/**
 * Verify a license key is valid for a given site.
 * Returns { valid, reason }.
 */
async function verifyLicense(licenseKey, siteUrl) {
  if (!licenseKey) {
    return { valid: false, reason: 'Missing license_key' };
  }

  const keys = loadKeys();

  if (!keys.has(licenseKey)) {
    return { valid: false, reason: 'Invalid license key' };
  }

  // Placeholder: in production, validate siteUrl against license record
  // e.g. check domain binding, activation count, expiry date, etc.

  return { valid: true };
}

module.exports = { isLicensingEnabled, verifyLicense };
