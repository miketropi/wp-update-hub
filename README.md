# WP Update Hub

A lightweight Node.js service that acts as a custom update server for WordPress plugins and themes hosted on GitHub. It fetches release data from any GitHub repository, caches ZIP files on Cloudflare R2, and returns a WordPress-compatible update API response with pre-signed download URLs.

## How It Works

```
WordPress  ──GET /update?repo=owner/repo──▶  WP Update Hub  ──▶  GitHub API
                                                    │
                                                    ▼
                                              Cloudflare R2
                                             (ZIP cache layer)
                                                    │
WordPress  ◀── download_url (pre-signed R2 URL) ───┘
```

1. WordPress sends a request with the GitHub repo (e.g. `owner/repo`).
2. The server fetches the latest release (or a specific tag) via the GitHub API.
3. The ZIP is cached on Cloudflare R2 (if configured).
4. A WordPress-compatible JSON payload is returned, with `download_url` pointing to a pre-signed R2 URL.
5. WordPress downloads the ZIP directly from R2 — your server is never in the download path.

When R2 is not configured, the server falls back to proxying/redirecting downloads through the `/download` endpoint.

## Features

- **Dynamic repos** — pass any GitHub repo as `owner/repo` or a full URL
- **Private repo support** — authenticate with a GitHub token; token is never exposed to clients
- **Cloudflare R2 caching** — ZIPs are cached on first request; subsequent downloads are served from R2
- **Pre-signed URLs** — `download_url` is a time-limited R2 URL (configurable expiry, default 1h)
- **Download proxy** — fallback `/download` endpoint when R2 is disabled
- **Markdown changelog** — GitHub release notes are converted to HTML for WordPress admin
- **In-memory caching** — release metadata cached with configurable TTL (default 5 min)
- **Cache management** — inspect, clear individual entries, or flush all via API
- **Security** — helmet headers, rate limiting, domain whitelist, SSRF prevention
- **Error handling** — structured JSON errors with appropriate HTTP status codes

## Quick Start

### Prerequisites

- Node.js 18+
- (Optional) Cloudflare R2 bucket + API token for ZIP caching

### Installation

```bash
git clone https://github.com/your-user/wp-update-hub.git
cd wp-update-hub
npm install
cp .env.example .env
```

### Configuration

Edit `.env` to match your setup:

**Core:**

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Port the server listens on |
| `GITHUB_TOKEN` | _(empty)_ | GitHub personal access token (required for private repos) |
| `CACHE_TTL_MS` | `300000` | In-memory cache duration in milliseconds (5 minutes) |
| `ALLOWED_DOMAINS` | `github.com` | Comma-separated list of allowed repository hosts |

**Cloudflare R2 (optional — leave empty to disable):**

| Variable | Default | Description |
|---|---|---|
| `R2_ACCOUNT_ID` | _(empty)_ | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | _(empty)_ | R2 API token access key |
| `R2_SECRET_ACCESS_KEY` | _(empty)_ | R2 API token secret |
| `R2_BUCKET_NAME` | `wp-update-hub` | R2 bucket name |
| `R2_PUBLIC_URL` | _(empty)_ | Public CDN URL for the bucket (optional) |
| `R2_PRESIGN_EXPIRY` | `3600` | Pre-signed URL expiry in seconds (1 hour) |

### Run

```bash
# Production
npm start

# Development (auto-restart on file changes)
npm run dev
```

## API Reference

### `GET /health`

Health check.

```json
{ "status": "ok" }
```

---

### `GET /update`

Returns WordPress-compatible update information for a GitHub-hosted plugin or theme.

**Query Parameters:**

| Param | Required | Description |
|---|---|---|
| `repo` | Yes | `owner/repo` or full GitHub URL |
| `type` | No | `plugin` (default) or `theme` |
| `tag` | No | Specific release tag; defaults to latest |

**Example:**

```
GET /update?repo=woocommerce/woocommerce&type=plugin
```

**Response:**

```json
{
  "name": "woocommerce",
  "slug": "woocommerce",
  "version": "10.6.1",
  "download_url": "https://your-bucket.r2.cloudflarestorage.com/woocommerce/woocommerce/10.6.1.zip?X-Amz-Signature=...",
  "requires": "5.0",
  "tested": "6.7",
  "requires_php": "7.4",
  "type": "plugin",
  "last_updated": "2026-03-12T19:14:25Z",
  "sections": {
    "description": "woocommerce – delivered via WP Update Hub.",
    "changelog": "<p>10.6.1</p>"
  }
}
```

When R2 is disabled, `download_url` points to the `/download` proxy instead.

---

### `GET /download`

Fallback endpoint that serves the ZIP file. When R2 is enabled, redirects to a pre-signed URL. When R2 is disabled, streams/redirects from GitHub.

| Param | Required | Description |
|---|---|---|
| `repo` | Yes | `owner/repo` or full GitHub URL |
| `tag` | Yes | Release tag (e.g. `v1.2.0`) |

---

### `GET /cache`

Returns current in-memory cache status.

```json
{
  "active": 2,
  "expired_cleaned": 0,
  "ttl_ms": 300000,
  "entries": [
    { "key": "woocommerce/woocommerce:latest", "expires_in_ms": 289000 }
  ]
}
```

### `DELETE /cache`

Flush all cached entries.

### `DELETE /cache/entry?repo=owner/repo`

Clear cache for a specific repository.

---

### Error Responses

| Status | Condition |
|---|---|
| `400` | Missing or invalid `repo` parameter, blocked domain |
| `404` | No GitHub release found for the repository |
| `429` | Rate limit exceeded (60 requests/min) or GitHub rate limit |
| `502` | GitHub API error or invalid token |

## WordPress Integration

In your plugin or theme, hook into the WordPress update system:

```php
add_filter('pre_set_site_transient_update_plugins', function ($transient) {
    $response = wp_remote_get(
        'https://your-server.com/update?repo=you/your-plugin'
    );

    if (is_wp_error($response)) {
        return $transient;
    }

    $data = json_decode(wp_remote_retrieve_body($response));

    if (version_compare($data->version, YOUR_PLUGIN_VERSION, '>')) {
        $transient->response['your-plugin/your-plugin.php'] = (object) [
            'slug'        => $data->slug,
            'new_version' => $data->version,
            'package'     => $data->download_url,
            'url'         => 'https://github.com/you/your-plugin',
        ];
    }

    return $transient;
});
```

## Project Structure

```
src/
  server.js                  Entry point
  app.js                     Express app setup
  controllers/
    update.controller.js     /update request handler
    download.controller.js   /download request handler
    cache.controller.js      /cache management handler
  services/
    github.service.js        GitHub API client + WP payload builder
    r2.service.js            Cloudflare R2 integration + pre-signed URLs
  utils/
    parser.js                URL validation & version normalization
    cache.js                 In-memory TTL cache
    markdown.js              Markdown → HTML conversion
  middleware/
    errorHandler.js          Centralized error handling
  routes/
    update.routes.js         /update route
    download.routes.js       /download route
    cache.routes.js          /cache routes
```

## License

ISC
