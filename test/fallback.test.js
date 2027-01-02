import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const bundle = readFileSync(new URL('../dist/index.js', import.meta.url), 'utf8');
const id = '1234567890123456789';
const photo = { type: 'photo', url: 'https://pbs.twimg.com/media/test.jpg' };
const normalLink = 'https://x.com/example/status/' + id + '?tag=private';

// Exercise the bundled downloader and Gopeed entry point with no network access.
function extension({ enabled, result = {}, envelope, errors, extra, http = 200, items = [photo], statusId = id, status = 200 } = {}) {
  let resolve;
  const requests = [];
  const downloaderHosts = [];
  const primaryIds = [];
  class MockXHR {
    onloadend = null;
    setRequestHeader() {}
    getAllResponseHeaders() { return 'content-type: application/json\r\n'; }
    open(_method, url) {
      this.url = url;
      const target = new URL(url);
      downloaderHosts.push(target.hostname);
      const variables = target.searchParams.get('variables');
      if (variables) primaryIds.push(JSON.parse(variables).tweetId);
    }
    send() {
      this.status = this.url.includes('guest/activate') || this.url.includes('pastebin.com') ? 200 : http;
      this.readyState = 4;
      this.responseText = JSON.stringify(this.url.includes('guest/activate')
        ? { guest_token: 'fixture' }
        : { data: { tweetResult: envelope === undefined ? { result } : envelope }, errors, ...extra });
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
    requests, downloaderHosts, primaryIds,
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

test('an empty tweet result is not sent to the fallback by default', async () => {
  const link = normalLink.split('?')[0] + '/video/1?private=do-not-forward';
  for (const enabled of [undefined, false, 'false', 0, '0', 'yes', ['true']]) {
    const app = extension({ enabled, result: null });
    await assert.rejects(app.resolve(link), /Public post fallback/);
    assert.equal(app.requests.length, 0);
  }
});

test('empty tweet result on a video/1 link can use the opt-in fallback', async () => {
  const link = normalLink.split('?')[0] + '/video/1?private=do-not-forward';
  const video = { type: 'video', formats: [
    { bitrate: 9, url: 'https://video.twimg.com/media/low.mp4' },
    { bitrate: 25, url: 'https://video.twimg.com/media/high.mp4' },
  ] };
  for (const enabled of [true, 'true', '1']) {
    const app = extension({ enabled, result: null, items: [video] });
    const res = await app.resolve(link);
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].url, 'https://api.fxtwitter.com/2/status/' + id);
    assert.deepEqual({ ...app.requests[0].options }, { credentials: 'omit', redirect: 'error' });
    assert.equal(res.files.length, 1);
    assert.equal(res.files[0].req.url, video.formats[1].url);
  }
});

test('do not fall back on an explicit logged-out restriction', async () => {
  const app = extension({ enabled: true, result: { reason: 'NsfwLoggedOut' } });
  await assert.rejects(app.resolve(), /sensitive content/);
  assert.equal(app.requests.length, 0);
});

test('missing tweet fallback rejects mismatched IDs and unavailable responses', async () => {
  for (const spec of [{ statusId: '101' }, { status: 401 }, { status: 403 }, { status: 404 }, { status: 429 }]) {
    const app = extension({ enabled: true, result: null, ...spec });
    await assert.rejects(app.resolve(), /Tweet metadata unavailable/);
    assert.equal(app.requests.length, 1);
  }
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

test('an HTTP 200 error or a restricted result never becomes a public lookup', async () => {
  for (const spec of [
    { result: null, errors: [{ message: 'Rate limit exceeded', code: 88 }] },
    { result: null, errors: [{ message: 'Not authorized to see this status.', code: 179 }] },
    { result: { __typename: 'TweetUnavailable', reason: 'LoggedOut' } },
    { result: { __typename: 'TweetTombstone' } },
    { result: null, extra: { code: 403, message: 'Forbidden' } },
    { result: null, extra: { error_description: 'Forbidden' } },
    { result: 'unauthorized' },
    { result: [{ reason: 'Protected' }] },
    { envelope: { __typename: 'TweetUnavailable', result: null } },
    { envelope: [null] },
    { result: { __typename: 'TweetWithVisibilityResults', tweet: null, tweetInterstitial: { reason: 'LoggedOut' } } },
    { result: { __typename: 'TweetWithVisibilityResults', tweet: { __typename: 'Tweet' } } },
    { result: { __typename: 'Tweet', rest_id: '111' } },
    { result: { __typename: 'TweetWithVisibilityResults', tweet: { reason: 'LoggedOut' } } },
    { result: {}, errors: [{ message: 'Unknown error' }] },
    { result: { __typename: 'Tweet', reason: 'Protected', legacy: null } },
  ]) {
    const app = extension({ enabled: true, ...spec });
    await assert.rejects(app.resolve());
    assert.equal(app.requests.length, 0);
  }
});

test('primary HTTP failures remain on the primary path', async () => {
  for (const http of [401, 403, 429, 503]) {
    const app = extension({ enabled: true, result: null, http });
    await assert.rejects(app.resolve());
    assert.equal(app.requests.length, 0);
  }
});

test('an opted-in picker request also recovers an empty tweet result', async () => {
  const app = extension({ enabled: true, result: null });
  const res = await app.resolve(normalLink, { anchor: { id: 'media' } });
  assert.equal(app.requests.length, 1);
  assert.equal(res.files[0].req.url, photo.url);
});

test('a fallback is never attempted for an invalid status path', async () => {
  const app = extension({ enabled: true, result: null });
  await assert.rejects(app.resolve('https://x.com/example/status/' + id + '/unknown'));
  assert.equal(app.requests.length, 0);
});

test('numeric handles never replace the requested status ID in the primary lookup', async () => {
  for (const handle of ['123user', '123', 'example', 'i/web']) {
    const app = extension({ enabled: true, result: null });
    await app.resolve('https://x.com/' + handle + '/status/' + id + '/video/1?ref=123');
    assert.deepEqual(app.primaryIds, [id]);
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].url, 'https://api.fxtwitter.com/2/status/' + id);
  }
});

test('a numeric handle works without any fallback when X returns media', async () => {
  const result = {
    legacy: { id_str: id, entities: { media: [{ type: 'photo', media_url_https: photo.url }] } },
    views: { count: '1' },
    core: { user_results: { result: { legacy: {} } } },
  };
  const app = extension({ result });
  const res = await app.resolve('https://twitter.com/123user/status/' + id + '/photo/1');
  assert.deepEqual(app.primaryIds, [id]);
  assert.equal(app.requests.length, 0);
  assert.equal(res.files[0].req.url, photo.url);
});
