# Scenic Route

Route-image studio. Import a GPS activity, choose how much of the surrounding map to show, and generate a stylized image of the route to share.

The application assembles prompts locally with fixed route-fidelity rules and exact text. The image model on OpenRouter chooses aesthetic treatments and renders the poster from geographic grounding images. Refinement sends the current poster, available grounding images, and the user’s edit request directly to the image model. Finished images live in a gallery.

Production: [https://scenic-route.ca](https://scenic-route.ca)

## Flow

1. Create an account with email and password, or continue with Google.
2. Import one or more tracks, then select an activity. The map can show streets, satellite, or the schematic.
3. **Create image** uses the defaults: the full track, annotations off, every geography layer on, the Minimal theme, one variant, and a 4:5 frame. On a phone this is the launch sheet; **Customize** opens the rest of the editor. On a wider screen the composer is the full editor, and the button reads **Generate image**.
4. While an image is generating it appears in **Gallery** as a pending card. Open a finished image to download it, share it, favourite it, read its details, **Refine image** with a follow-up prompt, or **Edit setup** and generate again from the same crop, geography, and theme.

## Customize

These controls stay off the default path. **Edit setup** restores them from the image that was generated.

- **Crop** trims the track and snaps to recorded pauses. Start and finish markers can be shown or hidden.
- **Geography** draws OpenStreetMap context: major roads, residential streets, paths and trails, railways, lakes, rivers, forest, parks, farmland, wetlands, grassland, beaches, coastline, rock, cliffs, and glaciers. Visibility is local; changing a checkbox does not refetch the map. The extent can be the whole map box, a corridor along the route, a tighter band with wider ends, whole areas the route touches, a rotated box, a convex hull, the inside of a loop, or a rectangle or polygon drawn on the map.
- **Annotations** are temporarily paused. New setups use a single red GPS track without landmark discs, coloured trail stretches or lettered regions. Existing gallery images and their saved annotation data remain available.
- **Stats** default to title, date, distance, and moving time. Sport, elapsed time, elevation gain, and average speed can be added when the activity has them. An optional people list prints the names of who did the activity in the title block.
- **Themes** are Middle-earth, Vintage topo, Minimal, Blueprint, WPA park, Watercolour journal, Art deco, 16-bit RPG, Risograph, Linen postcard, Art nouveau, Bauhaus, and Modernist. Themes with palette choices default to a signature named palette; Watercolor chooses washes from the map. The desktop composer can plan more than one theme at once; the phone editor keeps a single theme.

Named trails come from named OpenStreetMap paths and trail-route relations, or from stretches named in the editor. A Strava account export supplies activity names and stats, not trail geometry.

## Setup

```bash
cd ~/Projects/scenic-route
npm install
cp .env.example .env.local
docker compose up -d --wait
```

Create an OpenRouter key at [https://openrouter.ai/keys](https://openrouter.ai/keys):

```
OPENROUTER_API_KEY=
OPENROUTER_IMAGE_MODEL=meta/muse-image
```

```bash
npm run dev
```

Open [http://localhost:5174](http://localhost:5174). Email/password signup requires email verification. Without `RESEND_API_KEY` and `RESEND_FROM`, the development API prints verification and password-reset links in its log. Production requires working Resend configuration. Google sign-in is enabled when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. After signing in, choose **Import activities**. You can upload GPX, FIT, or TCX files individually or in batches, including gzip-compressed tracks. A full Strava account-export ZIP can be uploaded directly; the importer reads `activities.csv` and matching files without retaining the original archive.

Imported tracks are stored per account in Postgres (`DATABASE_URL`, default `scenic_route`). An existing `data/scenic-route.sqlite` is imported once if the database is empty. Images are written under `data/` unless R2 is configured (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`).

New generation batches require R2 for reference uploads. The browser uploads the packed reference images once via `/api/poster/references`; models, variants, and retries reuse the returned account-scoped batch ID. The API normally sends private, signed HTTPS GET URLs to OpenRouter. Template preparation uses reference metadata only; it never sends images to a chat model. Links are renewed for each request and last 24 hours; upload IDs last seven days. Saved poster references remain available for later edits and variants. Signed URL credentials are redacted from LLM traces.

Configure an R2 lifecycle rule to delete objects under `references/` after seven days (leave `posters/` intact). Batch expiry is enforced by the API, but physical cleanup requires this bucket rule. R2 credentials need object read and write access; the bucket does not need public access or browser CORS because uploads pass through the API.

## Monthly poster limits

Accounts can generate **40 posters per UTC calendar month** by default, including edits and variants. Only successfully saved/published posters count. Active requests reserve capacity so simultaneous generations cannot exceed the allowance; failed requests, missing outputs, and failed publication release that reservation when the attempt is settled. Orphaned reservations expire. Deleting a published poster does not restore allowance.

Account settings show usage, remaining capacity, and the reset date. Requests that exceed the remaining allowance return HTTP 429; background jobs show the same message on their failed card. Quota is checked when a queued job starts generation.

To grant unlimited access to an existing account, run against the desired database (`DATABASE_URL`, otherwise the local database):

```bash
npm run poster:limit -- user@example.com unlimited
npm run poster:limit -- user@example.com 40
```

On upgrade, accounts with the previous 50-poster limit move to 40; other custom limits and unlimited access are preserved, along with all existing usage.

The second command restores the default limit. Other nonnegative integer limits are also supported. Overrides take effect immediately and preserve existing usage. This is a server-side operator command; users cannot change their own allowance. The database field is `"user".poster_monthly_limit`: `40` by default, `NULL` for unlimited.

## Layout

| Path | Role |
|------|------|
| `apps/web` | Vite + React + MapLibre UI (port 5174) |
| `apps/api` | Hono: auth, imports, Postgres, OSM/Overpass, prompt templates, image gen (port 8790) |
| `data/` | OSM cache and local images (legacy SQLite is imported on first Postgres boot) |

## Commands

```bash
npm run db:up
npm run dev
npm test
npm run build
```

`npm run test:geography:live -- --strict` runs live geography API smoke tests across
eight locations and six map scales, with cold, warm, and saved-scene cache phases.
It needs local PostgreSQL and internet access; results and timing logs are saved
under `data/geography-smoke/`. See [the geography smoke-test runbook](docs/runbooks/geography-smoke.md)
for coverage, options, and fixture isolation.

## Application logging

API and worker logs are appended as JSONL to `data/logs/api-YYYY-MM-DD.jsonl`
using UTC dates. Existing `console.log`/`info` messages use info severity;
`debug`, `warn`, and `error` keep their corresponding severity. Structured
geography timing records use debug. File writes run asynchronously in order.

`LOG_FILE_LEVEL=debug` and `LOG_CONSOLE_LEVEL=info` are the defaults, so detailed
timings are kept in files while the terminal displays normal information,
warnings, and errors. Configure either threshold independently with `debug`,
`info`, `warn`, `error`, or `off`; `LOG_DIR` changes the output directory. Restart
the process after editing environment configuration. Log files are ignored by
Git, rotate by UTC day, and are retained until removed or archived externally.

## Schematic performance diagnostics

The editor retains all geography layers for its current activity. Geography visibility changes redraw locally; landmark selections and distance changes still request updated context. Identical pending context requests in the browser and OSM requests in the API share their work. Successful OSM responses, including empty results, use the existing seven-day disk cache; incomplete/error responses are rejected.

To inspect performance:

- In browser DevTools, inspect `/api/poster/context/...` and its `Server-Timing` header: `prepare` covers activity loading and track preparation, `sources` covers OpenStreetMap loading and geometry conversion, `process` covers layer splitting and annotation calculations, and `serialize` covers response serialization. The Network panel also reports response size and transfer time.
- Browser User Timing entries retain the latest `schematic.context.fetch`, `schematic.context.body-and-parse`, and `schematic.render-and-png` measurements. Inspect them with `performance.getEntriesByType("measure").filter(entry => entry.name.startsWith("schematic."))` in DevTools.
- Start the API with `OSM_TIMING=1` for cache hit/miss/in-flight events, successful request durations and bytes, and per-query fetch/conversion durations. These debug records go to the log file by default; use `LOG_CONSOLE_LEVEL=debug` to display them too. They omit coordinates, query strings, and activity IDs. Fetch time includes disk-cache access or endpoint retries; query groups can overlap, so their durations should not be summed as total request latency.

Image generation allows ten minutes per image by default. Set `OPENROUTER_IMAGE_TIMEOUT_MS` to a positive integer in milliseconds to change the per-image deadline; multi-image requests multiply it by the requested image count. Restart the API after changing the environment setting.

Production generation and refinement traces use shared, user-scoped R2 storage. Dedicated local workers without R2 log trace IDs/status only; other local calls write `data/llm-traces/`. Each request logs its trace ID at start and completion. A trace left with `lifecycle: "running"` indicates no completion was recorded (for example, an API restart); it does not prove the provider failed. Finished traces include each HTTP attempt's phase, status, response headers, request/response byte counts, provider error metadata, nested network error causes, concurrent request counts in this API process, deadline timing, and heartbeat delays. Header logging uses an allowlist for request IDs, `Retry-After`, `X-RateLimit-*`, and timing/content metadata; it excludes authentication and cookies. Image bytes are summarized in traces as before.

For a failure, inspect `diagnostics.attempts`: `waiting-for-headers` means no HTTP response was received; `reading-body` means headers arrived but the body failed or stalled. `providerError.metadata` and rate-limit headers can distinguish OpenRouter limits from upstream provider errors. `timeoutTimerDelayMs` and `maxHeartbeatDelayMs` show delayed local execution, which can result from event-loop blocking or machine sleep; they cannot distinguish those causes by themselves. These traces describe what the app observed, and cannot determine a provider's internal cause when no response arrives. Backend generation, refinement, and variant job failures are restored after reload during their retention period and can be retried manually.

## Production

The Fly.io app is `scenic-route` (`scenic-route.fly.dev` is the fallback host). Production Postgres is Neon, and images are stored in R2. Hostname-sensitive config is env-only (`WEB_ORIGIN`, `BETTER_AUTH_URL`, `RESEND_FROM`, `DATABASE_URL`). Local defaults in `.env.example` stay on `localhost`.

For routine deployments from a clean, up-to-date `main` checkout, run `npm run deploy`. It builds the image before pausing submissions, finishes accepted image jobs, drains the current worker, deploys to the existing combined machine, checks health and live worker readiness, and restores the prior submission setting. If replacement or verification fails, submissions remain paused and the script prints recovery commands. The script supports the current single combined machine; separate API/worker deployments require the [worker runbook](docs/runbooks/image-workers.md). Test the deployment orchestration locally with `npm run test:deploy` (mocked Fly commands; no production changes).


Initial prompts are assembled locally from the selected style, palette, typography, atmosphere note, exact text, and reference metadata. The image model chooses title placement, route color, marker appearance, and background treatments within geometry, palette, and text constraints. Generation and refinement do not require `OPENROUTER_MODEL`. The compatibility endpoint `POST /api/poster/plan` returns a template-built spec, zero cost, and no model identifier. New specs include `promptTemplateVersion: 1` and the complete prompt in `finalPrompt`. Records save the original design brief (`basePrompt`) and ordered edit requests (`editRequests`) separately from the actual image request. Refinement uses a fixed edit template with the current poster as image 1 and grounding images numbered from 2. Variants use the original brief plus ordered edits, with grounding images numbered from 1; later edits override earlier design instructions while preserving geographic fidelity. Legacy refinement chains recover their brief and edits from saved parent records when available. Reopening setup builds a fresh prompt from current inputs.

Batch creation uploads reference sheets and submits jobs to a durable PostgreSQL queue. Generation, refinement, and variants share fair scheduling across all workers: initially 128 global active jobs, eight active and 64 unfinished jobs per user. Submission IDs are deduplicated across restarts and replicas; reuse with different input returns 409. Workers hold no database connections while calling the image provider or uploading output. Private attempt objects become gallery images only after an atomic publication transaction. The gallery restores pending and failed cards after reload; API restarts retain accepted jobs.

On the production combined process, committed submissions and retries wake the worker immediately. Once no queued/running jobs remain, it stops querying Postgres until the next submission or a 30-minute recovery/cleanup check, allowing Neon to scale to zero. Startup always checks durable work. Active work continues to use one-second scheduling and per-attempt lease heartbeats. Separate worker processes retain one-second polling because they cannot receive in-process API wakeups. Gallery polling runs only while jobs are pending and the tab is visible; opening/focusing the gallery or submitting/retrying work refreshes it.

Local `npm run dev` starts API, worker, and web as separate processes after migration. `npm run dev:worker` adds another worker. See [image worker operations](docs/runbooks/image-workers.md) for local storage, shared capacity, manual maintenance, and job recovery.

By default, batches may select at most eight distinct theme/palette combinations; multiple models and image variants for a combination do not count as extra selections. The composer and server enforce the account's effective selection limit before preparing any jobs. Older saved setups retain their selections but must fit that limit before generation. This selection cap is separate from concurrent request limits.

The shared scheduler atomically admits whole batches against each user's unfinished limit. Queued, running, and retry-backoff jobs count; admission overflow returns 503. Waiting users take turns, with FIFO within each user. Lowering an account's limits affects subsequent admissions and starts. There is no global waiting-job cap. The global active ceiling is stored in PostgreSQL; use `npm run jobs:control -- capacity <limit>` to change it across all workers.

Backend jobs retry explicit upstream HTTP 429/502/503/504 at most twice, after 5 and 15 seconds plus jitter, honoring longer Retry-After hints. Backoff releases the active slot while retaining the job's unfinished allowance, so later submissions cannot displace an accepted retry. Ready retries rejoin the fair scheduler; generation jobs reuse the prepared prompt; saved-image jobs retain the source ID, edit text, model, and annotations and refresh source/reference URLs when executing. Connection interruptions, local deadlines, malformed responses, and other failures require manual retry because completion and charges may be ambiguous. Manual retry starts a fresh three-attempt allowance.

Spending is controlled by the prepaid OpenRouter account balance, with no application-level monthly spending cap. A provider credit rejection (HTTP or structured `error.code` 402) marks generation, refinement, or variant jobs Failed with a clear insufficient-provider-credit message. Each queued request that receives the rejection becomes Failed; its quota reservation and scheduler slot are released. Failed jobs require manual retry and never resume after a calendar reset or balance refill. Structured `error.metadata.limit_source=openrouter_in_flight_budget` is shown as temporary provider spending capacity, rather than exhausted credit; this also requires manual retry and does not expand the approved transient retry policy. See [OpenRouter error handling](https://openrouter.ai/docs/api_reference/errors-and-debugging) and [credit limits](https://openrouter.ai/docs/api_reference/limits) for the provider contract.

Poster refinement uses the same image provider queue and deadline handling as generation, with no separate chat request. The local Vite proxy has no independent timeout; the API enforces the deadlines.

Refinement optionally accepts freehand area annotations. “Mark an area” draws magenta outlines with white borders; Undo and Clear remove marks. Coordinates are normalized to the poster and reset when switching versions. The API renders an annotated copy at the source image dimensions and sends the clean poster as image 1, the annotated copy as image 2, and geographic grounding from image 3 onward. The prompt links the marks to the refinement text and excludes them from the output. Successful annotated refinements retain the exact annotated PNG separately as `<posterId>.annotation.png`, accessible through the account-scoped `/api/posters/:id/annotation.png` endpoint and “View saved annotation” in the refinement editor. The saved copy remains available after deleting the source poster and is deleted with its own refinement or account. Earlier transient annotations cannot be recovered. Marks are visual guidance, not a strict edit mask. Annotated requests require a model reference limit of at least three; models with smaller limits can still refine without marks.

Job state is intentionally discarded on API restart; completed images remain in storage. Failures can be dismissed. Finished/failed job state and submission IDs are retained for up to 24 hours. Refinement and variant jobs use the same polling, failure dismissal, manual retries, account limits, and submission deduplication as generation batches. Each style/model job stores its prepared template prompt. There is no cancellation or completion notification.

API and worker roles may run on separate machines with shared PostgreSQL and R2. `fly.toml` configures the initial combined rollout; `fly.workers.toml` prepares separate API/worker process groups. Planned worker releases pre-drain old workers before termination. See the worker runbook before switching production roles.

### Sign-in configuration

Email/password authentication includes signup, email verification, and password reset. Regular sign-in uses the password. Verification links sign users in after confirming their email; password resets revoke existing sessions.

For Google sign-in, create a **Web application** OAuth client in Google Cloud, configure the consent screen, and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the API. Register the appropriate authorized redirect URI for each environment:

- Local: `http://localhost:5174/api/auth/callback/google`
- Production: `https://scenic-route.ca/api/auth/callback/google`

Use separate Google Cloud projects and OAuth clients for development and public production use. For temporary live-site testing, the development client can include both callback URLs; keep local credentials in `.env.local` and configure live credentials through Fly secrets. If the consent screen is in testing mode, add the Google accounts that will test sign-in. Restart the API after changing credentials. The Google button is unavailable until both credentials are configured. Keep the client secret on the server.

The reset-password page is `/reset-password`. Verification and Google callbacks return to `/`. Magic-link sign-in has been removed; existing users can use password reset to set a password. No account or content migration is performed.

Google profile photos are shown in the account menu and refreshed when Google accounts are linked or used to sign in. Accounts without a working photo display an initial instead.

The account menu includes **Feedback & suggestions**, available to admitted and waitlisted users. Messages (up to 5,000 characters) are emailed to `info@scenic-route.ca` using the existing `RESEND_API_KEY` and `RESEND_FROM` configuration, with the account email as reply-to. Delivery failures keep the message available for retry and offer a direct email link. `POST /api/feedback` requires an authenticated session and a trusted browser origin; submission attempts are limited to three per account per ten minutes in each API process. Feedback is optional and is not saved in the application database.

Account settings includes **Delete account**. Users confirm by entering their account email. Authenticated `DELETE /api/account` requires a trusted Origin and `{ "email": "account@example.com" }`. Deletion purges activities, file fingerprints, per-account settings, poster files (including orphaned files), reference uploads, generation jobs, traces, saved geography scenes, quota usage, credentials, and sessions. Active requests or generations return 409; retry after they finish. Storage errors return 503 and retain the account so the purge can be retried. HTTP account access uses advisory locks; image workers use durable ownership and publication checks. Deletion also checks active attempts and unresolved uploads, blocks new claims, and retains a cleanup tombstone for late files. Older unscoped diagnostic and scene-cache files are discarded on deletion because their ownership cannot be recovered. New traces and scenes are stored per account.

### Per-account generation limits

An operator can override active requests, unfinished jobs, and theme/palette selections for an account:

```sh
npm run image:limits -- user@example.com 32 64 32
npm run poster:limit -- user@example.com unlimited
```

Each of the three `image:limits` values accepts a positive integer, `unlimited`, or `default`. For example, `unlimited unlimited unlimited` removes individual generation limits; `default default default` restores the configured active default (normally eight), 64 unfinished jobs, and eight selections. The monthly image quota is managed separately by `poster:limit`.

The command connects to the database in `.env.local` / `.env` (or the supplied environment); use the intended database. Changes apply on the account's next poster request without restarting the API; reload an open composer to refresh its selection allowance. Lowering limits does not cancel accepted work: new submissions wait for room and subsequent starts respect the new active ceiling. The PostgreSQL global concurrency ceiling and 200-job request-size validation remain in force; pool sizes are independently configurable. Overrides are stored by account ID and can only be changed by the operator command/database access, not by client request fields.

## Operator runbooks

Routine deployment and rollback: [operations](docs/runbooks/operations.md). Job diagnosis and manual maintenance: [image workers](docs/runbooks/image-workers.md). Database/image backup and isolated restore: [recovery](docs/runbooks/recovery.md). Containment, reporting assessment, and communications: [incident response](docs/runbooks/privacy-incident.md). Historical validation records live in [prelaunch evidence](docs/prelaunch-evidence/operator-runbooks.md); they are not current operational instructions.

## Poster evaluation lab

The [LLM judge and manual evaluation tools](docs/poster-judge.md) compare saved posters with their references, collect human ratings, review disagreements, annotate teaching examples and compare rubric/few-shot experiments. They run separately from the app; generated images, ratings and reports stay outside version control.

### Procedural Bauhaus, Minimal and Modernist posters

Choose **Bauhaus**, **Minimal** or **Modernist** in the regular Themes picker. These themes always render procedurally. For mixed selections, each procedural theme renders in sequence before the remaining themes enter the image-model queue. Only image-model selections count toward the model selection limit. The server uses the activity's crop, the saved geography scene, and the selected layers and extent to create one poster per palette. The composer shuffles eligible title layouts across palettes without repeats until each has been used. Each poster stores its layout, and retries preserve the batch. The gallery receives the full batch together, with PNG and SVG downloads and the saved editor setup. The renderer runs one batch at a time per API process and returns a retryable busy response when occupied. It uses no image-model calls or generation credits.

All three themes render a GPS activity as a 2:3 vector print with a separate title block, map and location footer.

**Bauhaus** defaults to Primary with yellow land, blue water and a red route. Bayer uses off-white land and black water. Dessau pairs concrete grey with cobalt blue. The map spans the sheet between black bars. Lowercase Latin titles use geometric SVG paths. Names with accents, numbers or other scripts use system sans-serif text.

```sh
npm run poster:bauhaus -- path/to/activity.gpx --location "City · Region" --out ./prints
```

**Minimal** uses hairline roads, muted map fills and a single accent route. The command below renders all ten palettes. For one print, use `--palette` with `red`, `process-blue`, `forest-green`, `international-orange`, `burgundy`, `ultramarine`, `monochrome`, `midnight`, `kraft` or `glacier`.

```sh
npm run poster:minimal -- path/to/activity.gpx --location "City · Region" --out ./prints
```

**Modernist** uses flat silhouettes. The original palettes are Studio, Pool and Cobalt. Four additional presets adapt Modernist color relationships to the same map layers. The digital inks are interpretive choices.

- `de-stijl` gives water the blue plane, parks the yellow and the track the red, with black street lines on ivory. [Mondrian, *Composition in Red, Blue, and Yellow*, MoMA](https://www.moma.org/collection/works/80160)
- `ember` pairs peach paper with burnt-orange water and a deep red-orange route. Yellow marks parkland. [Albers, *Homage to the Square: “Yes”*, National Gallery of Art](https://www.nga.gov/artworks/195048-homage-square-yes)
- `light-rising` puts a lemon-yellow track on a slate ground with pale blue water. Albers recorded yellow, gray and a mixture of white and blue on the reverse of the painting. [Albers, *Study for Homage to the Square: Light Rising*, National Gallery of Art](https://www.nga.gov/artworks/74822-study-homage-square-light-rising)
- `green-proof` uses a single green hue in several values, from sage water to a forest-green route, inspired by a one-ink lithograph on paper. [Kelly, *Green*, National Gallery of Art](https://www.nga.gov/artworks/136478-green)

```sh
npm run poster:modernist -- path/to/activity.gpx --location "City · Region" --out ./prints
```

Minimal randomly picks from `column-grid`, `lower-margin`, `quiet-field` and `letterspaced`. Modernist picks from `staircase`, `orbit`, `waterline` and `book-jacket`. Pass a specific name to the CLI with `--layout`. The original `wide-headline`, `centered-stack` and `corner-stack` remain available explicitly. Bauhaus also supports `asymmetric`, `vertical` and `exhibition`. Use `--layout all` to compare every placement on the same map. Each layout gets its own output filename.

The command writes an editable SVG and a 1600 × 2400 PNG for each palette. Use `--palette pool` for one print, or override the GPX title and distance/date line with `--title` and `--subtitle`. The location defaults to coordinates from the track. Geography comes from the existing map loader, which uses OpenStreetMap for local detail and Natural Earth for wider views or fallback. For repeatable offline runs, pass `--scene path/to/scene.json` with a saved Scenic Route geography scene covering the track.
