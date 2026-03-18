const {
  S3Client,
  HeadObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

let client = null;

function isEnabled() {
  return !!(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  );
}

function getClient() {
  if (client) return client;
  client = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  return client;
}

function bucket() {
  return process.env.R2_BUCKET_NAME;
}

/**
 * Build a consistent R2 object key: "owner/repo/tag.zip"
 */
function objectKey(owner, repo, tag) {
  return `${owner}/${repo}/${tag}.zip`;
}

/**
 * Check whether a ZIP already exists in R2.
 */
async function exists(owner, repo, tag) {
  if (!isEnabled()) return false;
  try {
    await getClient().send(
      new HeadObjectCommand({ Bucket: bucket(), Key: objectKey(owner, repo, tag) })
    );
    return true;
  } catch (err) {
    if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
      return false;
    }
    console.error('[R2] HeadObject error:', err.message);
    return false;
  }
}

/**
 * Return a readable stream of the cached ZIP from R2.
 */
async function getStream(owner, repo, tag) {
  const result = await getClient().send(
    new GetObjectCommand({ Bucket: bucket(), Key: objectKey(owner, repo, tag) })
  );
  return {
    stream: result.Body,
    contentLength: result.ContentLength,
  };
}

/**
 * Upload a ZIP buffer or stream to R2.
 */
async function upload(owner, repo, tag, body, contentLength) {
  const key = objectKey(owner, repo, tag);
  await getClient().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: 'application/zip',
      ContentLength: contentLength || undefined,
    })
  );
  console.log(`[R2] Uploaded ${key}`);
}

/**
 * If R2_PUBLIC_URL is set, return a direct public link to the cached file.
 * Otherwise return null (the server will stream it).
 */
function publicUrl(owner, repo, tag) {
  const base = process.env.R2_PUBLIC_URL;
  if (!base) return null;
  return `${base.replace(/\/+$/, '')}/${objectKey(owner, repo, tag)}`;
}

/**
 * Generate a pre-signed GET URL for a cached ZIP in R2.
 * Expiry is controlled by R2_PRESIGN_EXPIRY (seconds), default 1 hour.
 */
async function getPresignedUrl(owner, repo, tag) {
  const expiresIn = Number(process.env.R2_PRESIGN_EXPIRY) || 3600;
  const key = objectKey(owner, repo, tag);

  const url = await getSignedUrl(
    getClient(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ResponseContentType: 'application/zip',
      ResponseContentDisposition: `attachment; filename="${repo}-${tag}.zip"`,
    }),
    { expiresIn }
  );

  console.log(`[R2] Pre-signed URL generated for ${key} (expires in ${expiresIn}s)`);
  return url;
}

module.exports = { isEnabled, exists, getStream, upload, publicUrl, getPresignedUrl };
