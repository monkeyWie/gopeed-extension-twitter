import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const bundle = readFileSync(new URL('../dist/index.js', import.meta.url), 'utf8');
const id = '1234567890123456789';
const photo = { type: 'photo', url: 'https://pbs.twimg.com/media/test.jpg' };
const normalLink = 'https://x.com/example/status/' + id + '?tag=private';

// Exercise the bundled downloader and Gopeed entry point with no network access.
function extension({ enabled, result = {}, items = [photo], statusId = id, status = 200 } = {}) {
  let resolve;
  const requests = [];
  const downloaderHosts = [];
  class MockXHR {
    onloadend = null;
    setRequestHeader() {}
    getAllResponseHeaders() { return 'content-type: application/json\r\n'; }
    open(_method, url) {
      this.url = url;
      downloaderHosts.push(new URL(url).hostname);
    }
    send() {
      this.status = 200;
      this.readyState = 4;
      this.responseText = JSON.stringify(this.url.includes('guest/activate')
        ? { guest_token: 'fixture' }
        : { data: { tweetResult: { result } } });
      this.onloadend();
    }
  }
  const gopeed = {
    settings: { publicFallback: enabled, cookie: 'fixture=value' },
    events: { onResolve: fn => { resolve = fn; } },
    logger: { debug() {} },
  };
  const fetch = async (url, options) => {
    requests.push({ url, options });
    return { status, json: async () => ({ code: 200, status: { id: statusId, media: { all: items } } }) };
  };
  runInNewContext(bundle, { URL, URLSearchParams, setTimeout, clearTimeout, XMLHttpRequest: MockXHR, fetch, gopeed, MessageError: Error });
  return {
    requests, downloaderHosts,
    async resolve(url = normalLink, browser) {
      const ctx = { req: { url, browser } };
      await resolve(ctx);
      return ctx.res;
    },
  };
}

test('missing legacy metadata gives an actionable error with no fallback by default', async () => {
  for (const enabled of [undefined, false, 'false']) {
    const app = extension({ enabled });
    await assert.rejects(app.resolve(), /Tweet metadata unavailable/);
    assert.equal(app.requests.length, 0);
    // Existing twitter-downloader requests use XHR. The fallback must not
    // introduce any additional destination when it is switched off.
    assert.ok(app.downloaderHosts.length > 0);
    for (const host of app.downloaderHosts) {
      assert.ok(['pastebin.com', 'api.twitter.com', 'twitter.com'].includes(host), host);
    }
  }
});

test('opt-in fallback sends only the numeric ID and chooses the highest bitrate MP4', async () => {
  const best = 'https://video.twimg.com/media/high.mp4?tag=1';
  const video = { type: 'video', formats: [
    { bitrate: 10, url: 'https://video.twimg.com/media/low.mp4' },
    { bitrate: 50, url: best },
    { bitrate: 100, url: 'https://example.invalid/high.mp4' },
  ] };
  const app = extension({ enabled: true, items: [video, photo] });
  const result = await app.resolve();
  const baseline = extension({ enabled: false });
  await assert.rejects(baseline.resolve());
  assert.deepEqual(app.downloaderHosts, baseline.downloaderHosts);
  assert.equal(app.requests.length, 1);
  assert.equal(app.requests[0].url, 'https://api.fxtwitter.com/2/status/' + id);
  assert.deepEqual({ ...app.requests[0].options }, { credentials: 'omit', redirect: 'error' });
  assert.equal(result.files.length, 2);
  assert.equal(result.files[0].name, 'twitter-status-' + id + '-1.mp4');
  assert.deepEqual({ ...result.files[0].req }, { url: best });
  assert.equal(result.files[1].req.url, photo.url);
});

test('unrelated X errors never trigger the fallback', async () => {
  const app = extension({ enabled: true, result: null });
  await assert.rejects(app.resolve(), /Tweet not found/);
  assert.equal(app.requests.length, 0);
});

test('rejects wrong IDs, failed requests and untrusted media URLs', async () => {
  for (const options of [
    { statusId: '123' }, { status: 403 }, { status: 429 },
    { items: [{ type: 'video', url: 'https://video.twimg.com.invalid/a.mp4' }] },
    { items: [{ type: 'photo', url: 'https://pbs.twimg.com@example.invalid/a.jpg' }] },
  ]) {
    const app = extension({ enabled: 'true', ...options });
    await assert.rejects(app.resolve(), /Tweet metadata unavailable/);
    assert.equal(app.requests.length, 1);
  }
});

test('the browser media picker can use the opt-in fallback without forwarding the page URL', async () => {
  const { browser } = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const [media] = browser.anchors;
  const app = extension({ enabled: true });
  const result = await app.resolve(normalLink, { anchor: { id: media.id } });
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0].req.url, photo.url);
  assert.equal(app.requests.length, 1);
  assert.equal(app.requests[0].url, 'https://api.fxtwitter.com/2/status/' + id);
});

test('a successful primary response never calls the opt-in fallback', async () => {
  const result = {
    legacy: { id_str: id, entities: { media: [{ type: 'photo', media_url_https: photo.url }] } },
    views: { count: '1' },
    core: { user_results: { result: { legacy: {} } } },
  };
  const app = extension({ enabled: true, result });
  const res = await app.resolve();
  assert.equal(res.files[0].req.url, photo.url);
  assert.equal(app.requests.length, 0);
});
