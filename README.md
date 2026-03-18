# WP Update Hub

A lightweight Node.js service that acts as a custom update server for WordPress plugins and themes hosted on GitHub. It fetches release data from any GitHub repository, caches ZIP files on Cloudflare R2, and returns a WordPress-compatible update API response — with optional license verification and pre-signed download URLs.

## How It Works

```
WordPress  ──GET /update?repo=...&license_key=...&site_url=...──▶  WP Update Hub  ──▶  GitHub API
                                                                         │
                                                                   License check
                                                                   Metadata parse
                                                                         │
                                                                         ▼
                                                                   Cloudflare R2
                                                                  (ZIP cache layer)
                                                                         │
WordPress  ◀── download_url (/download?token=<JWT>) ────────────────────┘
         │
         └──▶  GET /download?token=<JWT>  ──▶  verify token  ──▶  R2 pre-signed URL / GitHub proxy
```

1. WordPress sends a request with the GitHub repo, license key, and site URL.
2. The server validates the license and fetches the latest release via the GitHub API.
3. Plugin metadata (`requires`, `tested`, `requires_php`) is parsed from the source file header.
4. The ZIP is cached on Cloudflare R2 (if configured).
5. A WordPress-compatible JSON payload is returned with a token-protected `download_url`.
6. WordPress requests the download — the token is verified, then the ZIP is served.

When licensing is disabled, the flow works without `license_key`/`site_url`. When R2 is disabled, downloads fall back to the `/download` proxy.

## Features

- **Dynamic repos** — pass any GitHub repo as `owner/repo` or a full URL
- **Private repo support** — authenticate with a GitHub token; token is never exposed to clients
- **License verification** — optional JWT-based license gate on updates and downloads
- **Plugin metadata extraction** — reads `Requires at least`, `Tested up to`, `Requires PHP` from the plugin header
- **Cloudflare R2 caching** — ZIPs are cached on first request; subsequent downloads served from R2
- **Pre-signed URLs** — time-limited R2 URLs (configurable expiry, default 1h)
- **Download proxy** — fallback `/download` endpoint when R2 is disabled
- **Markdown changelog** — GitHub release notes converted to HTML for WordPress admin
- **In-memory caching** — release metadata cached with configurable TTL (default 5 min)
- **Cache management** — inspect, clear individual entries, or flush all via API
- **Security** — helmet headers, rate limiting, domain whitelist, SSRF prevention, JWT tokens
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

**License Verification (optional — off by default):**

| Variable | Default | Description |
|---|---|---|
| `LICENSE_ENABLED` | `false` | Set to `true` to require license verification |
| `JWT_SECRET` | _(empty)_ | Secret key for signing download tokens (required when licensing is on) |
| `JWT_EXPIRY` | `900` | Download token expiry in seconds (15 minutes) |
| `LICENSE_KEYS` | _(empty)_ | Comma-separated list of valid license keys |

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
| `main_file` | No | Path to plugin PHP file for metadata extraction (e.g. `plugins/myplugin/myplugin.php`) |
| `license_key` | When licensing enabled | Valid license key |
| `site_url` | When licensing enabled | Site URL bound to the license |

**Example (without licensing):**

```
GET /update?repo=woocommerce/woocommerce&type=plugin
```

**Example (with licensing):**

```
GET /update?repo=you/your-plugin&license_key=your-key&site_url=https://yoursite.com
```

**Response:**

```json
{
  "name": "WooCommerce",
  "slug": "woocommerce",
  "version": "10.6.1",
  "download_url": "https://your-server.com/download?token=eyJhbG...",
  "requires": "6.8",
  "tested": "6.9",
  "requires_php": "7.4",
  "type": "plugin",
  "last_updated": "2026-03-12T19:14:25Z",
  "sections": {
    "description": "WooCommerce – delivered via WP Update Hub.",
    "changelog": "<p>10.6.1</p>"
  }
}
```

When licensing is disabled, `download_url` points directly to a pre-signed R2 URL or the `/download` proxy. When licensing is enabled, `download_url` contains a short-lived JWT token.

Metadata fields (`requires`, `tested`, `requires_php`, `name`) are extracted from the plugin's PHP header when possible, with safe defaults as fallback.

---

### `GET /download`

Serves the ZIP file. When licensing is enabled, requires a valid JWT token. When R2 is enabled, redirects to a pre-signed URL.

**When licensing is enabled:**

| Param | Required | Description |
|---|---|---|
| `token` | Yes | JWT download token from `/update` response |

**When licensing is disabled:**

| Param | Required | Description |
|---|---|---|
| `repo` | Yes | `owner/repo` or full GitHub URL |
| `tag` | Yes | Release tag (e.g. `v1.2.0`) |

---

### `POST /generate-download-token`

Standalone endpoint to generate a download token. Useful for custom WordPress integrations.

**Request Body (JSON):**

```json
{
  "license_key": "your-license-key",
  "site_url": "https://yoursite.com",
  "repo": "owner/repo",
  "tag": "v1.2.3"
}
```

**Success Response:**

```json
{ "token": "eyJhbGciOiJIUzI1NiIs..." }
```

**Error Responses:**

| Status | Condition |
|---|---|
| `400` | Missing required fields or licensing not enabled |
| `403` | Invalid license key |

---

### `GET /cache`

Returns current in-memory cache status.

```json
{
  "active": 2,
  "expired_cleaned": 0,
  "ttl_ms": 300000,
  "entries": [
    { "key": "woocommerce/woocommerce:latest:_auto", "expires_in_ms": 289000 }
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
| `403` | License verification failed, invalid/expired download token |
| `404` | No GitHub release found for the repository |
| `429` | Rate limit exceeded (60 requests/min) or GitHub rate limit |
| `502` | GitHub API error or invalid GitHub token |

## WordPress Integration

Add the following to your plugin's main file or a dedicated updater class. Replace the constants with your own values.

```php
define('MY_PLUGIN_SLUG', 'your-plugin');
define('MY_PLUGIN_FILE', 'your-plugin/your-plugin.php');
define('MY_PLUGIN_VERSION', '1.0.0');
define('MY_LICENSE_KEY', get_option('my_plugin_license_key'));
define('MY_UPDATE_SERVER', 'https://your-server.com');
```

### Check for Updates (`pre_set_site_transient_update_plugins`)

This hook tells WordPress a new version is available:

```php
add_filter('pre_set_site_transient_update_plugins', function ($transient) {
    if (empty($transient->checked)) {
        return $transient;
    }

    $url = add_query_arg([
        'repo'        => 'you/your-plugin',
        'license_key' => MY_LICENSE_KEY,
        'site_url'    => home_url(),
        'main_file'   => MY_PLUGIN_FILE,
    ], MY_UPDATE_SERVER . '/update');

    $response = wp_remote_get($url, ['timeout' => 15]);

    if (is_wp_error($response)) {
        return $transient;
    }

    $data = json_decode(wp_remote_retrieve_body($response));

    if (!empty($data->version) && version_compare($data->version, MY_PLUGIN_VERSION, '>')) {
        $transient->response[MY_PLUGIN_FILE] = (object) [
            'slug'        => $data->slug,
            'plugin'      => MY_PLUGIN_FILE,
            'new_version' => $data->version,
            'package'     => $data->download_url ?? '',
            'url'         => 'https://github.com/you/your-plugin',
            'tested'      => $data->tested ?? '',
            'requires'    => $data->requires ?? '',
        ];
    }

    return $transient;
});
```

### Plugin Information Modal (`plugins_api`)

This hook powers the "View details" popup in the WordPress admin:

```php
add_filter('plugins_api', function ($result, $action, $args) {
    if ($action !== 'plugin_information' || ($args->slug ?? '') !== MY_PLUGIN_SLUG) {
        return $result;
    }

    $url = add_query_arg([
        'repo'        => 'you/your-plugin',
        'license_key' => MY_LICENSE_KEY,
        'site_url'    => home_url(),
        'main_file'   => MY_PLUGIN_FILE,
    ], MY_UPDATE_SERVER . '/update');

    $response = wp_remote_get($url, ['timeout' => 15]);

    if (is_wp_error($response)) {
        return $result;
    }

    $data = json_decode(wp_remote_retrieve_body($response));

    if (empty($data->version)) {
        return $result;
    }

    return (object) [
        'name'            => $data->name,
        'slug'            => $data->slug,
        'version'         => $data->version,
        'author'          => '<a href="https://github.com/you">Your Name</a>',
        'homepage'        => 'https://github.com/you/your-plugin',
        'download_link'   => $data->download_url ?? '',
        'requires'        => $data->requires ?? '',
        'tested'          => $data->tested ?? '',
        'requires_php'    => $data->requires_php ?? '',
        'last_updated'    => $data->last_updated ?? '',
        'sections'        => [
            'description' => $data->sections->description ?? '',
            'changelog'   => $data->sections->changelog ?? '',
        ],
        'banners'         => [],
    ];
}, 10, 3);
```

### Secure Download Package (`upgrader_package_options`)

If your license token is short-lived, this hook ensures a fresh token is fetched right before download:

```php
add_filter('upgrader_package_options', function ($options) {
    if (empty($options['package']) || strpos($options['package'], MY_UPDATE_SERVER) === false) {
        return $options;
    }

    $url = add_query_arg([
        'repo'        => 'you/your-plugin',
        'license_key' => MY_LICENSE_KEY,
        'site_url'    => home_url(),
        'main_file'   => MY_PLUGIN_FILE,
    ], MY_UPDATE_SERVER . '/update');

    $response = wp_remote_get($url, ['timeout' => 15]);

    if (!is_wp_error($response)) {
        $data = json_decode(wp_remote_retrieve_body($response));
        if (!empty($data->download_url)) {
            $options['package'] = $data->download_url;
        }
    }

    return $options;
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
    license.controller.js    /generate-download-token handler
    cache.controller.js      /cache management handler
  services/
    github.service.js        GitHub API client + WP payload builder
    r2.service.js            Cloudflare R2 integration + pre-signed URLs
    metadata.service.js      Plugin header extraction from GitHub
    license.service.js       License key validation
    token.service.js         JWT download token sign/verify
  utils/
    parser.js                URL validation & version normalization
    cache.js                 In-memory TTL cache
    markdown.js              Markdown → HTML conversion
  middleware/
    errorHandler.js          Centralized error handling
  routes/
    update.routes.js         /update route
    download.routes.js       /download route
    license.routes.js        /generate-download-token route
    cache.routes.js          /cache routes
```

## License

ISC
