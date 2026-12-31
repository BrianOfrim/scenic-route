import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createApiApp } from "./index";
import { recordParticipation } from "./participation";
import { closeDb, initDb, query } from "./db";
import { closeAccountLocks, withAccountAccess } from "./accountLifecycle";
import { createLocalStore, resetPosterStore } from "./storage";
import { getActivity, deleteImportedByIds } from "./activities";
import { generatePoster, modifyPoster, variantPoster, PosterError } from "./poster";
import { buildInitialPoster } from "./planner";
import type { AuthUser } from "./auth";
import sharp from "sharp";
import { DATA_DIR, OSM_CACHE_DIR } from "./paths";
import { GEOGRAPHY_VERSION } from "./osm/geographyPolicy";
import { getPosterQuota } from "./posterQuota";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "scenic-authorization-"));
const store = createLocalStore(root);
const users = ["alice", "bob"].map(name => ({ id: `authorization-${name}-${randomUUID()}`, email: `${name}-${randomUUID()}@example.com` }));
const [alice, bob] = users;
const posterId = "20261008T000000Z-abcdef";
const spec = buildInitialPoster({ activity: {}, title: "Alice private ride", subtitle: "", stats: [], style: { id: "test", label: "Test", prompt: "Test" }, aspectRatio: "3:4", grounding: [{ index: 1, role: "route-only", legend: "" }], geography: [], pois: [] }).spec;
const app = createApiApp(async headers => users.find(user => headers.get("Cookie") === `test-user=${user.id}`) ?? null);
const request = (user: AuthUser | null, url: string, method = "GET", body?: unknown, origin = "http://localhost:5174") => app.request(url, {
  method, headers: { ...(user ? { Cookie: `test-user=${user.id}` } : {}), Origin: origin, "Content-Type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

const policyEnv = ["TERMS_VERSION", "AI_CONSENT_VERSION", "TERMS_ROUTE", "PRIVACY_ROUTE"] as const;
const previousPolicy = policyEnv.map(name => process.env[name]);
before(async () => {
  // These integration tests use the default local database only, never account credentials.
  assert.ok(!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).hostname === "127.0.0.1" || new URL(process.env.DATABASE_URL).hostname === "localhost");
  process.env.TERMS_VERSION = "test-reviewed-terms-v1";
  process.env.AI_CONSENT_VERSION = "test-ai-v1";
  process.env.TERMS_ROUTE = "/terms";
  process.env.PRIVACY_ROUTE = "/privacy";
  await initDb();
  resetPosterStore(store);
  for (const user of users) {
    await query('INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $1, $2, true)', [user.id, user.email]);
    await recordParticipation(user.id, { eligible: true, terms: true, ai: true, termsVersion: "test-reviewed-terms-v1", aiVersion: "test-ai-v1" });
    await query(`INSERT INTO activities (user_id, id, name, type, sport_type, start_date, distance, imported, latlng) VALUES ($1, 42, $2, 'Ride', 'Ride', '2026-10-08', 100, 1, '[[51,-115],[51.1,-115.1]]')`, [user.id, user === alice ? "Alice private ride" : "Bob private ride"]);
  }
  await store.put(alice.id, `${posterId}.json`, Buffer.from(JSON.stringify({ posterId, userId: alice.id, activityId: 42, title: "Alice private ride", spec, prompt: "private", referenceCount: 1 })), "application/json");
  await store.put(alice.id, `${posterId}.png`, Buffer.from("private image"), "image/png");
  await store.put(alice.id, `${posterId}.thumb.webp`, Buffer.from("private thumbnail"), "image/webp");
  await store.put(alice.id, `${posterId}.ref-1.png`, Buffer.from("private grounding"), "image/png");
  await store.put(alice.id, `${posterId}.annotation.png`, Buffer.from("private annotation"), "image/png");
});
after(async () => {
  policyEnv.forEach((name, index) => {
    if (previousPolicy[index] === undefined) delete process.env[name];
    else process.env[name] = previousPolicy[index];
  });
  await query('DELETE FROM activities WHERE user_id = ANY($1::text[])', [users.map(user => user.id)]);
  await query('DELETE FROM activity_file_ids WHERE user_id = ANY($1::text[])', [users.map(user => user.id)]);
  await query('DELETE FROM settings WHERE key = ANY($1::text[])', [users.flatMap(user => [`imported_id_next:${user.id}`, `poster_activity_rebind_v1:${user.id}`])]);
  await query('DELETE FROM "user" WHERE id = ANY($1::text[])', [users.map(user => user.id)]);
  resetPosterStore();
  fs.rmSync(root, { recursive: true, force: true });
  await closeAccountLocks();
  await closeDb();
});

const mutations: [string, string][] = [
  ["POST", "/api/poster/background"],
  ["POST", "/api/poster/perspective"],
  ["POST", "/api/activities/import"], ["POST", "/api/activities/remove"],
  ["POST", "/api/poster/landmark"], ["POST", "/api/poster/references"], ["POST", "/api/poster/plan"],
  ["POST", "/api/poster/procedural"], ["POST", "/api/poster/modify"], ["POST", "/api/poster/variant"],
  ["POST", "/api/poster/jobs"], ["POST", "/api/poster/jobs/guessed/retry"], ["DELETE", "/api/poster/jobs/guessed"],
  ["PATCH", `/api/posters/${posterId}`], ["DELETE", `/api/posters/${posterId}`], ["DELETE", "/api/account"],
];
test("every protected mutation rejects anonymous and foreign-origin requests before dispatch", async () => {
  for (const [method, url] of mutations) {
    assert.equal((await request(null, url, method, {})).status, 401, `${method} ${url}`);
    assert.equal((await request(alice, url, method, {}, "https://sibling.attacker.example")).status, 403, `${method} ${url}`);
  }
  const crossSite = await app.request("/api/activities/remove", { method: "POST", headers: { Cookie: `test-user=${alice.id}`, "Sec-Fetch-Site": "cross-site" }, body: "{}" });
  assert.equal(crossSite.status, 403);
});

test("regular background preview sends map references to Muse 2 and charges once", async t => {
  const endpoint = "/api/poster/background";
  const previous = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test-key";
  t.after(() => {
    if (previous === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = previous;
  });
  const png = await sharp({ create: { width: 20, height: 30, channels: 3, background: "blue" } }).png().toBuffer();
  const image = "data:image/png;base64," + png.toString("base64");
  const body = { references: [image, image], titleArea: "top left", plan: {
    aspectRatio: "2:3", title: "Lake Agnes", stats: [{ label: "Distance", value: "5 km" }],
    style: { id: "watercolour", label: "Watercolour", prompt: "Watercolour washes." },
  } };
  const before = await getPosterQuota(alice.id);
  const provider = t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const input = JSON.parse(String(init.body));
    assert.equal(input.model, "meta/muse-image-2");
    assert.equal(input.aspect_ratio, "2:3");
    assert.equal(input.input_references.length, 2);
    assert.match(input.prompt, /No GPS route/);
    assert.match(input.prompt, /"Lake Agnes"; "5 km"/);
    assert.match(input.prompt, /top left/);
    assert.doesNotMatch(input.prompt, /route-only|red overlay/i);
    return Response.json({ data: [{ b64_json: png.toString("base64") }] });
  });
  assert.equal((await request(alice, endpoint, "POST", { ...body, references: [] })).status, 400);
  const result = await request(alice, endpoint, "POST", body);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { image });
  assert.equal(provider.mock.callCount(), 1);
  assert.equal((await getPosterQuota(alice.id)).used, before.used + 1);
});

test("Perspective Lab sends one camera reference and charges only a successful image", async t => {
  const endpoint = "/api/poster/perspective";
  const originalKey = process.env.OPENROUTER_API_KEY;
  const originalModel = process.env.OPENROUTER_IMAGE_MODEL;
  process.env.OPENROUTER_API_KEY = "test-key";
  process.env.OPENROUTER_IMAGE_MODEL = "test/camera";
  t.after(() => {
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.OPENROUTER_IMAGE_MODEL;
    else process.env.OPENROUTER_IMAGE_MODEL = originalModel;
  });
  const bytes = await sharp({ create: { width: 30, height: 20, channels: 3, background: "green" } }).jpeg().toBuffer();
  const image = "data:image/jpeg;base64," + bytes.toString("base64");
  const body = { image, aspectRatio: "3:2", direction: "Watercolour" };
  const before = await getPosterQuota(alice.id);
  const provider = t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const input = JSON.parse(String(init.body));
    assert.equal(input.aspect_ratio, "3:2");
    assert.equal(input.input_references.length, 1);
    assert.equal(input.input_references[0].image_url.url, image);
    assert.match(input.prompt, /Watercolour/);
    return Response.json({ data: [{ b64_json: bytes.toString("base64") }] });
  });
  assert.equal((await request(alice, endpoint, "POST", { ...body, image: "invalid" })).status, 400);
  const result = await request(alice, endpoint, "POST", body);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { image, model: "test/camera" });
  assert.equal(provider.mock.callCount(), 1);
  assert.equal((await getPosterQuota(alice.id)).used, before.used + 1);
});

test("activity IDs are resolved inside the session account, including overlapping IDs", async () => {
  for (const user of users) {
    const response = await request(user, "/api/activities/42");
    assert.equal(response.status, 200);
    assert.equal((await response.json()).activity.name, user === alice ? "Alice private ride" : "Bob private ride");
  }
  await query('INSERT INTO activities (user_id, id, name, type, sport_type, start_date, distance, imported) VALUES ($1, 99, $1, $1, $1, $1, 1, 1)', [alice.id]);
  assert.equal(await getActivity(bob.id, 99), null);
  for (const url of ["/api/activities/99", "/api/poster/location/99", "/api/poster/geography/99"]) assert.equal((await request(bob, url)).status, 404);
  const context = await request(bob, "/api/poster/context/99");
  assert.equal(context.status, 400);
  assert.match((await context.json()).error, /not found/);
  const landmark = await request(bob, "/api/poster/landmark", "POST", { activityId: 99, query: "peak" });
  assert.equal(landmark.status, 400);
  assert.match((await landmark.json()).error, /not found/);
  await assert.rejects(
    generatePoster(bob.id, { activityId: 99, spec, references: ["data:image/png;base64,iVBORw0KGgo="] }),
    error => error instanceof PosterError && error.status === 404,
  );
  assert.deepEqual((await deleteImportedByIds(bob.id, [99])).deleted, []);
  assert.ok(await getActivity(alice.id, 99));
  const removed = await request(bob, "/api/activities/remove", "POST", { ids: [42, 99], userId: alice.id });
  assert.equal(removed.status, 200);
  assert.ok(await getActivity(alice.id, 42));
  assert.equal(await getActivity(bob.id, 42), null);
});

test("guessed poster IDs cannot read, share/download, edit, delete or generate from another account", async () => {
  for (const suffix of ["", "/image.png", "/thumb.webp", "/ref-1.png", "/annotation.png"]) {
    const url = `/api/posters/${posterId}${suffix}`;
    assert.equal((await request(null, url)).status, 401);
    assert.equal((await request(bob, url)).status, 404, url);
    const own = await request(alice, url);
    assert.equal(own.status, 200);
    if (suffix) assert.equal(own.headers.get("cache-control"), "private, no-store");
  }
  assert.equal((await request(bob, `/api/posters/${posterId}`, "PATCH", { favorited: true, userId: alice.id })).status, 404);
  assert.equal((await request(bob, `/api/posters/${posterId}`, "DELETE")).status, 404);
  for (const endpoint of ["modify", "variant"]) {
    assert.equal((await request(bob, `/api/poster/${endpoint}`, "POST", { posterId, request: "steal", userId: alice.id, submissionId: `foreign-${endpoint}` })).status, 404);
  }
  assert.ok(await store.get(alice.id, `${posterId}.png`));
  assert.equal(JSON.parse((await store.get(alice.id, `${posterId}.json`))!.toString()).favorited, undefined);
  const ownFavorite = await request(alice, `/api/posters/${posterId}`, "PATCH", { favorited: true });
  assert.equal(ownFavorite.status, 200);
  assert.equal((await ownFavorite.json()).favorited, true);
  // Static hosting must never expose the object root outside /api authorization.
  for (const url of [`/data/posters/${alice.id}/${posterId}.png`, `/posters/${alice.id}/${posterId}.png`]) {
    const response = await request(null, url);
    assert.notEqual(await response.text(), "private image");
  }
});

test("persisted images cannot authorize client-supplied remote references", async () => {
  await assert.rejects(generatePoster(alice.id, {
    activityId: 42, spec, references: ["https://private.example/guessed-image.png"],
    persistReferences: ["data:image/png;base64,iVBORw0KGgo="],
  }), /base64 data URLs/);
});

test("annotated refinement retains the exact provider input independently of its source", async t => {
  const sourceId = "20261010T140000Z-ab1234";
  const originalKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test-key";
  const png = await sharp({ create: { width: 100, height: 150, channels: 3, background: "white" } }).png().toBuffer();
  let annotatedInput: Buffer | undefined;
  let outputId: string | undefined;
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/images/models")) return Response.json({ data: [{ id: "google/gemini-test-image", max_input_references: 3, max_images: 1 }] });
    if (url.endsWith("/endpoints")) return Response.json({ data: { max_input_references: 3 } });
    assert.equal(url, "https://openrouter.ai/api/v1/images");
    const body = JSON.parse(String(init?.body));
    annotatedInput = Buffer.from(body.input_references[1].image_url.url.split(",")[1], "base64");
    return Response.json({ data: [{ b64_json: png.toString("base64"), media_type: "image/png" }] });
  });
  try {
    await store.put(alice.id, `${sourceId}.json`, Buffer.from(JSON.stringify({
      posterId: sourceId, userId: alice.id, activityId: 42, title: "Saved ride", subtitle: "",
      spec, prompt: "Saved brief", referenceCount: 1, model: "google/gemini-test-image", aspectRatio: "3:4",
    })), "application/json");
    await store.put(alice.id, `${sourceId}.png`, png, "image/png");
    await store.put(alice.id, `${sourceId}.ref-1.png`, png, "image/png");
    const [output] = await withAccountAccess(alice.id, false, () => modifyPoster(alice.id, {
      posterId: sourceId, request: "Darken this area", variants: 1,
      annotation: [[{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }]],
    }));
    outputId = output.posterId;
    assert.equal(output.annotationUrl, `/api/posters/${outputId}/annotation.png`);
    assert.equal(output.referenceCount, 1, "annotation is not a geographic reference");
    const record = JSON.parse((await store.get(alice.id, `${outputId}.json`))!.toString());
    assert.equal(record.annotationUrl, output.annotationUrl);
    const page = await (await request(alice, "/api/posters/page")).json();
    assert.equal(page.posters.find((p: { posterId: string }) => p.posterId === outputId).annotationUrl, output.annotationUrl);
    await store.removeByPosterId(alice.id, sourceId);
    const saved = await request(alice, output.annotationUrl);
    assert.equal(saved.status, 200);
    assert.deepEqual(Buffer.from(await saved.arrayBuffer()), annotatedInput);
    assert.equal((await request(bob, output.annotationUrl)).status, 404);
    assert.equal((await request(null, output.annotationUrl)).status, 401);
    await store.removeByPosterId(alice.id, outputId!);
    assert.equal((await request(alice, output.annotationUrl)).status, 404);
  } finally {
    await store.removeByPosterId(alice.id, sourceId);
    if (outputId) await store.removeByPosterId(alice.id, outputId);
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = originalKey;
  }
});

test("gallery pages are account scoped and return only slim poster metadata", async () => {
  assert.equal((await request(null, "/api/posters/page")).status, 401);
  const foreign = await request(bob, "/api/posters/page");
  assert.equal(foreign.status, 200);
  assert.deepEqual(await foreign.json(), { posters: [], nextCursor: null });
  const own = await request(alice, "/api/posters/page");
  assert.equal(own.status, 200);
  assert.equal(own.headers.get("cache-control"), "private, no-store");
  const page = await own.json();
  assert.deepEqual(page.posters.map((p: { posterId: string }) => p.posterId), [posterId]);
  assert.equal(page.posters[0].spec, undefined);
  assert.equal(page.posters[0].prompt, undefined);
  assert.equal(page.nextCursor, null);
  assert.equal((await request(alice, "/api/posters/page?before=..%2Fbad")).status, 400);
});

test("gallery first page reads only 24 records and older pages have no duplicates", async () => {
  const ids = Array.from({ length: 30 }, (_, index) => `20261010T${String(index).padStart(6, "0")}Z-abcdef`);
  let reads = 0;
  try {
    for (const id of ids) {
      await store.put(alice.id, `${id}.json`, Buffer.from(JSON.stringify({
        posterId: id, userId: alice.id, activityId: 42, title: "Test page", createdAt: id,
      })), "application/json");
    }
    resetPosterStore({ ...store, async get(userId, name) {
      if (name.endsWith(".json")) reads += 1;
      return store.get(userId, name);
    } });
    const first = await (await request(alice, "/api/posters/page")).json();
    assert.equal(first.posters.length, 24);
    assert.equal(reads, 24);
    const second = await (await request(alice, `/api/posters/page?before=${first.nextCursor}`)).json();
    assert.equal(second.posters.length, 7);
    assert.equal(second.nextCursor, null);
    const allIds = [...first.posters, ...second.posters].map(p => p.posterId);
    assert.equal(new Set(allIds).size, 31);
    assert.ok(allIds.includes(posterId));
  } finally {
    resetPosterStore(store);
    for (const id of ids) await store.removeByPosterId(alice.id, id);
  }
});

test("owned saved posters can be refined or varied after their activity is removed", async t => {
  const sourceId = "20261010T120000Z-ab1234";
  const originalKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test-key";
  const providerCalls: { prompt: string; input_references: unknown[] }[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/images/models")) return Response.json({ data: [{ id: "google/gemini-test-image", max_input_references: 3, max_images: 1 }] });
    if (url.endsWith("/endpoints")) return Response.json({ data: { max_input_references: 3 } });
    assert.equal(url, "https://openrouter.ai/api/v1/images");
    providerCalls.push(JSON.parse(String(init?.body)));
    // Stop at the provider boundary: no real generation, costs, or saved outputs.
    return Response.json({ error: { message: "Test provider reached" } }, { status: 400 });
  });
  try {
    await store.put(alice.id, `${sourceId}.json`, Buffer.from(JSON.stringify({
      posterId: sourceId, userId: alice.id, activityId: 999999, title: "Saved ride", subtitle: "",
      spec, prompt: "Saved brief", referenceCount: 1, model: "google/gemini-test-image", aspectRatio: "3:4",
    })), "application/json");
    await store.put(alice.id, `${sourceId}.png`, Buffer.from("saved artwork"), "image/png");
    await store.put(alice.id, `${sourceId}.ref-1.png`, Buffer.from("saved grounding"), "image/png");
    for (const endpoint of ["modify", "variant"]) {
      const body = { posterId: sourceId, request: "Make the route green", variants: 1 };
      assert.equal((await request(bob, `/api/poster/${endpoint}`, "POST", { ...body, submissionId: `foreign-saved-${endpoint}` })).status, 404);
      await assert.rejects(withAccountAccess(alice.id, false, () =>
        endpoint === "modify" ? modifyPoster(alice.id, body) : variantPoster(alice.id, body)), /Test provider reached/);
    }
    assert.equal(providerCalls.length, 2);
    assert.equal(providerCalls[0].input_references.length, 2);
    assert.match(providerCalls[0].prompt, /Make the route green/);
    assert.equal(providerCalls[1].input_references.length, 1);
    await assert.rejects(generatePoster(alice.id, {
      activityId: 999999, spec, references: ["data:image/png;base64,c2F2ZWQ="],
    }), /activity not found/);
    assert.equal(providerCalls.length, 2);
  } finally {
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = originalKey;
    await store.removeByPosterId(alice.id, sourceId);
  }
});

test("unused synchronous generation endpoint is removed", async () => {
  assert.equal((await request(alice, "/api/poster/generate", "POST", {})).status, 404);
});

test("refinement and variant endpoints return queued jobs before provider execution", async t => {
  const { removeUserGenerationJobs } = await import("./generationJobs");
  t.mock.method(globalThis, "fetch", async (url: unknown) => {
    assert.ok(String(url).endsWith("/images/models"), "submission must not call the image generation provider");
    return Response.json({ data: [{ id: "test/model", max_images: 1 }] });
  });
  try {
    for (const kind of ["modify", "variant"]) {
      const response = await request(alice, `/api/poster/${kind}`, "POST", {
        posterId, request: "Make the route blue", submissionId: `saved-${kind}`,
      });
      assert.equal(response.status, 202);
      const payload = await response.json();
      assert.equal(payload.jobs[0].state, "queued");
      assert.equal(payload.jobs[0].previousPosterId, posterId);
      assert.equal(payload.posters, undefined);
    }
  } finally { removeUserGenerationJobs(alice.id); }
});

test("procedural variants publish together, preserve geography and support private gallery downloads", async t => {
  const indexed = process.env.POSTER_INDEX_ENABLED;
  process.env.POSTER_INDEX_ENABLED = "true";
  const activityId = 43;
  for (const user of users) {
    await query(`INSERT INTO activities (user_id, id, name, type, sport_type, start_date, distance, imported, latlng)
      VALUES ($1, $2, 'Procedural ride', 'Ride', 'Ride', '2026-10-08', 100, 1, '[[51,-115],[51.1,-115.1]]')`,
    [user.id, activityId]);
  }
  const sceneId = randomUUID().replaceAll("-", "").repeat(2);
  const dir = path.join(OSM_CACHE_DIR, "scenes", alice.id);
  t.after(async () => {
    if (indexed === undefined) delete process.env.POSTER_INDEX_ENABLED;
    else process.env.POSTER_INDEX_ENABLED = indexed;
    fs.rmSync(dir, { recursive: true, force: true });
    await query("DELETE FROM image_storage_attempts WHERE user_id=$1", [alice.id]);
  });
  fs.mkdirSync(dir, { recursive: true });
  const patch = { type: "FeatureCollection", features: [{ type: "Feature", properties: {},
    geometry: { type: "Polygon", coordinates: [[[-115,51],[-115.01,51],[-115,51.01],[-115,51]]] } }] };
  fs.writeFileSync(path.join(dir, `${sceneId}.json`), JSON.stringify({ scene: {
    policyVersion: GEOGRAPHY_VERSION, source: "overpass", ways: { parks: patch, water: patch },
  } }));
  const body = { activityId, submissionId: randomUUID(), sceneId, palettes: ["studio", "pool"],
    layout: "centered-stack", title: "Alice & parks", subtitle: "1 km", location: "Alberta",
    extent: { kind: "all" }, editor: { geographyMode: "manual", featureIds: ["parks"], cropStart: 0, cropEnd: 1 } };
  const quota = (await getPosterQuota(alice.id)).used;
  const submit = (user: AuthUser, input: unknown = body) => request(user, "/api/poster/procedural", "POST", input);
  assert.equal((await submit(bob)).status, 409, "another account cannot reuse the scene");
  const response = await submit(alice);
  assert.equal(response.status, 201, await response.clone().text());
  const { posters } = await response.json() as { posters: { posterId: string; paletteId: string; svgUrl: string; url: string }[] };
  assert.deepEqual(posters.map(p => p.paletteId), ["studio", "pool"]);
  const gallery = await (await request(alice, "/api/posters/page")).json() as { posters: { posterId: string }[] };
  assert.ok(posters.every(poster => gallery.posters.some(item => item.posterId === poster.posterId)));
  const [first] = posters;
  const svgResponse = await request(alice, first.svgUrl);
  assert.equal(svgResponse.status, 200);
  assert.equal(svgResponse.headers.get("content-disposition"), "attachment");
  const svg = await svgResponse.text();
  assert.match(svg, /Alice &amp; parks/);
  assert.match(svg, /fill="#b99b45"[^>]*opacity="0.9"><path/);
  assert.doesNotMatch(svg, /fill="#494846"[^>]*><path/);
  const png = await request(alice, first.url);
  const meta = await sharp(Buffer.from(await png.arrayBuffer())).metadata();
  assert.deepEqual([meta.width, meta.height], [1600, 2400]);
  assert.equal((await request(bob, first.svgUrl)).status, 404);
  assert.equal((await request(bob, first.url)).status, 404);
  const retried = await (await submit(alice)).json() as { posters: typeof posters };
  assert.deepEqual(retried.posters.map(p => p.posterId), posters.map(p => p.posterId));
  assert.equal((await getPosterQuota(alice.id)).used, quota);
  const minimal = { ...body, submissionId: randomUUID(), styleId: "swiss", layout: undefined,
    palettes: ["red", "process-blue", "forest-green", "international-orange", "burgundy", "ultramarine",
      "monochrome", "midnight", "kraft", "glacier"] };
  assert.equal((await submit(alice, { ...minimal, palettes: ["studio"] })).status, 400);
  assert.equal((await submit(alice, { ...minimal, styleId: "unknown" })).status, 400);
  assert.equal((await submit(alice, { ...minimal, layout: "exhibition" })).status, 400);
  const batch = await submit(alice, minimal);
  assert.equal(batch.status, 201, await batch.clone().text());
  const results = await batch.json() as { posters: import("./poster").PosterRecord[] };
  assert.deepEqual(results.posters.map(p => p.paletteId), minimal.palettes);
  const layouts = results.posters.map(p => p.proceduralLayout);
  for (let i = 0; i + 4 <= layouts.length; i += 4) {
    assert.deepEqual(layouts.slice(i, i + 4).sort(), ["column-grid", "letterspaced", "lower-margin", "quiet-field"]);
  }
  assert.ok(layouts.every((layout, i) => !i || layout !== layouts[i - 1]));
  const replay = await (await submit(alice, minimal)).json() as typeof results;
  assert.deepEqual(replay.posters.map(p => [p.posterId, p.proceduralLayout]),
    results.posters.map(p => [p.posterId, p.proceduralLayout]));
  for (const poster of results.posters) {
    assert.equal(poster.styleId, "swiss");
    assert.equal(poster.modelName, "Procedural Minimal");
    assert.deepEqual(poster.editor?.styleIds, ["swiss"]);
    assert.equal(poster.editor?.paletteId, poster.paletteId);
    const download = await request(alice, poster.svgUrl!);
    assert.equal(download.status, 200);
    assert.match(await download.text(), poster.proceduralLayout === "letterspaced" ? /letter-spacing="12"/ : /font-weight="900"/);
    assert.equal((await request(alice, poster.url)).status, 200);
  }
  assert.equal((await getPosterQuota(alice.id)).used, quota);
  const bauhaus = { ...body, submissionId: randomUUID(), styleId: "bauhaus", title: "River Ride", palettes: ["primary", "bayer", "dessau"] };
  assert.equal((await submit(alice, { ...bauhaus, palettes: ["red"] })).status, 400);
  const print = await submit(alice, bauhaus);
  assert.equal(print.status, 201, await print.clone().text());
  const { posters: prints } = await print.json() as { posters: import("./poster").PosterRecord[] };
  assert.deepEqual(prints.map(item => item.paletteId), bauhaus.palettes);
  const [poster] = prints;
  assert.equal(poster.modelName, "Procedural Bauhaus");
  assert.equal(poster.styleId, "bauhaus");
  assert.equal(poster.paletteId, "primary");
  assert.equal(poster.proceduralLayout, "centered-stack");
  assert.deepEqual(poster.editor?.paletteIdsByStyle, { bauhaus: bauhaus.palettes });
  assert.match(await (await request(alice, poster.svgUrl!)).text(), /aria-label="river"/);
  assert.equal((await request(alice, poster.url)).status, 200);
  assert.equal((await getPosterQuota(alice.id)).used, quota);
  const outsideExtent = await submit(alice, { ...body, submissionId: randomUUID(), palettes: ["studio"],
    extent: { kind: "ring", ring: [[-114, 52], [-114.01, 52], [-114, 52.01]] },
  });
  assert.equal(outsideExtent.status, 201, await outsideExtent.clone().text());
  const outside = await outsideExtent.json() as { posters: typeof posters };
  const outsideSvg = await (await request(alice, outside.posters[0].svgUrl)).text();
  assert.doesNotMatch(outsideSvg, /fill="#b99b45"[^>]*opacity="0.9"><path/);
});

test("Perspective shares one private capture across styles and recomposes without charging", async t => {
  const { GenerationJobQueue } = await import("./generationJobsMemory");
  const { resolveReferences } = await import("./referenceUploads");
  const previous = { ...process.env };
  // Never use a developer's configured cloud bucket for reference fixtures.
  process.env.R2_BUCKET = "";
  t.after(() => createLocalStore(path.join(DATA_DIR, "references")).removeUser(alice.id));
  process.env.OPENROUTER_API_KEY = "test-key";
  process.env.OPENROUTER_IMAGE_MODEL = "test/camera";
  process.env.PERSPECTIVE_POSTERS = "true";
  t.after(() => {
    for (const key of ["OPENROUTER_API_KEY", "OPENROUTER_IMAGE_MODEL", "PERSPECTIVE_POSTERS", "R2_BUCKET"]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  const size = { width: 1152, height: 1536 };
  const terrain = await sharp({ create: { ...size, channels: 3, background: "green" } }).jpeg().toBuffer();
  const mask = await sharp({ create: { ...size, channels: 4, background: "transparent" } })
    .composite([{ input: { create: { width: 12, height: 500, channels: 4, background: "#ffec36" } } }]).png().toBuffer();
  const image = "data:image/jpeg;base64," + terrain.toString("base64");
  const uploaded = await request(alice, "/api/poster/references", "POST", { references: [image, "data:image/png;base64," + mask.toString("base64")] });
  const { referenceBatchId } = await uploaded.json() as { referenceBatchId: string };
  assert.ok(referenceBatchId);
  const provider = t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const input = JSON.parse(String(init.body));
    assert.equal(input.input_references.length, 1);
    assert.equal(input.input_references[0].image_url.url, image);
    assert.doesNotMatch(input.prompt, /Alice/);
    return Response.json({ data: [{ b64_json: terrain.toString("base64") }] });
  });
  const before = (await getPosterQuota(alice.id)).used;
  const results: Awaited<ReturnType<typeof generatePoster>> = [];
  const queue = new GenerationJobQueue({
    getActivity, resolveReferences, maxImageOutputs: async () => 1, prepare: buildInitialPoster,
    generate: async (user, body) => {
      const result = await generatePoster(user, body);
      results.push(...result);
      return result;
    },
  });
  const track = await request(alice, "/api/activities/42/perspective-track?start=0&end=1");
  const { revision } = await track.json() as { revision: string };
  const statSettings = {
    ids: ["title", "distance"], units: "imperial" as const, locationMode: "place" as const,
    distanceMeters: 1609.344, date: null, sport: null, people: "Sam",
  };
  const finish = { title: "Alice & <Hill>", subtitle: "", stats: "1.0 mi · Sam", statSettings, placement: "Top" as const, showRoute: true, showMarkers: true, line: 0 as const };
  const jobs = (["Ghibli", "Cut Paper"] as const).map((style): import("./generationJobsMemory").JobInput => ({
    plan: { referenceBatchId, activity: {}, title: finish.title, subtitle: "", stats: [], style: { id: "perspective", label: style, prompt: "paint" }, aspectRatio: "3:4", geography: [], pois: [],
      grounding: [{ index: 1, role: "Alpine", legend: "" }, { index: 2, role: "GPS", legend: "" }] },
    generate: { activityId: 42, referenceBatchId, styleId: "perspective", perspective: {
      version: 1, style, format: "3:4", finish,
      camera: { revision, endpoints: [[0.25,0.5],[0.75,0.5]], position: [1,2,3], target: [0,0,0], crop: [0,1], height: 1, span: 0.01, visibility: "Ghosted", center: [0.5,0.5] },
    } },
  }));
  await assert.rejects(queue.submit(alice.id, { submissionId: randomUUID(), jobs: [jobs[0], jobs[0]] }), /only once/);
  const batch = { submissionId: randomUUID(), jobs };
  const accepted = await queue.submit(alice.id, batch);
  assert.deepEqual(accepted.map(job => job.paletteId), ["Ghibli", "Cut Paper"]);
  assert.deepEqual(await queue.submit(alice.id, batch), accepted);
  await Promise.all(queue.dispatch());
  assert.deepEqual(queue.list(alice.id), []);
  assert.deepEqual(results.map(p => p.styleName).sort(), ["Cut Paper", "Ghibli"]);
  assert.equal(new Set(results.map(p => p.posterId)).size, 2);
  assert.equal(results[0].batchId, referenceBatchId);
  assert.equal(results[1].batchId, referenceBatchId);
  assert.notEqual(results[0].prompt, results[1].prompt);
  const id = results[0].posterId;
  const url = "/api/posters/" + id;
  assert.equal((await request(bob, url + "/ref-2.png")).status, 404);
  assert.equal((await request(alice, url + "/ref-1.png")).headers.get("content-type"), "image/jpeg");
  const edit = { finish: { ...finish, showMarkers: false, color: "#cc1122" } };
  assert.equal((await request(bob, url + "/perspective-copy", "POST", edit)).status, 404);
  const response = await request(alice, url + "/perspective-copy", "POST", edit);
  assert.equal(response.status, 201);
  const copy = await response.json() as { posterId: string; perspective: { finish: typeof finish } };
  assert.deepEqual(copy.perspective.finish.statSettings, statSettings);
  assert.equal((await request(alice, url + "/perspective-copy", "POST", {
    finish: { ...finish, statSettings: { ...statSettings, units: "invalid" } },
  })).status, 400);
  assert.equal(copy.perspective.finish.showMarkers, false);
  const startPixel = async (poster: string) => sharp((await store.get(alice.id, poster + ".png"))!)
    .extract({ left: 288, top: 768, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  assert.deepEqual([...await startPixel(id)], [47, 158, 68]);
  assert.notDeepEqual(await startPixel(copy.posterId), await startPixel(id));
  assert.notEqual(copy.posterId, id);
  assert.notDeepEqual(await store.get(alice.id, id + ".png"), await store.get(alice.id, copy.posterId + ".png"));
  assert.equal(provider.mock.callCount(), 2);
  assert.equal((await getPosterQuota(alice.id)).used, before + 2);
});

test("route-only context returns editor data without map lookups", async t => {
  const provider = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected external request");
  });
  const url = "/api/poster/context/42?geography=route&features=named-water,lakes,cemeteries";
  const response = await request(alice, url);
  assert.equal(response.status, 200);
  const context = await response.json() as { latlng: number[][]; featureIds: string[]; stats: unknown[] };
  assert.deepEqual(context.latlng, [[51,-115],[51.1,-115.1]]);
  assert.ok(context.stats.length);
  assert.deepEqual(context.featureIds, []);
  assert.equal(provider.mock.callCount(), 0);
});

test("Perspective crops retain full GPS detail and segment gaps and respect the beta flag", async t => {
  const previous = process.env.PERSPECTIVE_POSTERS;
  t.after(() => {
    if (previous === undefined) delete process.env.PERSPECTIVE_POSTERS;
    else process.env.PERSPECTIVE_POSTERS = previous;
  });
  const points = Array.from({length: 3201}, (_, i) => [51 + i / 100000, -115]);
  await query(`INSERT INTO activities (user_id, id, name, type, sport_type, start_date, distance, imported, latlng, route_breaks)
    VALUES ($1, 92731, 'Segments', 'Ride', 'Ride', '2026-10-08', 3500, 1, $2, '[1600]')`, [alice.id, JSON.stringify(points)]);
  const url = "/api/activities/92731/perspective-track?start=20&end=1100";
  process.env.PERSPECTIVE_POSTERS = "false";
  assert.equal((await request(alice, url)).status, 404);
  process.env.PERSPECTIVE_POSTERS = "true";
  assert.equal((await request(bob, url)).status, 404);
  const result = await request(alice, url);
  assert.equal(result.status, 200);
  const track = await result.json() as { points: number[][]; breaks: number[] };
  assert.ok(track.points.length > 2000);
  assert.equal(track.breaks.length, 1);
  assert.deepEqual(track.points[track.breaks[0]], points[1600]);
  assert.deepEqual(track.points[track.breaks[0]-1], points[1599]);
});
