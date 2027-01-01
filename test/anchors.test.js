import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8').replace(/^import .*;/m, '');
async function resolve(req, media) {
  let handler;
  vm.runInNewContext(source, {
    URL, MessageError: Error,
    gopeed: { settings: {}, events: { onResolve(fn) { handler = fn; } }, logger: { debug() {} } },
    TwitterDL: async (url) => {
      assert.equal(url, 'https://twitter.com/example/status/123');
      return { status: 'success', result: { id: '123', media } };
    },
  });
  const ctx = { req };
  await handler(ctx);
  return ctx.res;
}

test('a post picked from the X timeline resolves photos and the highest bitrate video', async () => {
  const { browser } = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url)));
  const [anchor] = browser.anchors;
  assert.equal(anchor.mode, 'picker');
  assert.equal(anchor.source.attribute, 'href');
  const res = await resolve({ url: 'https://x.com/example/status/123', browser: { anchor: { id: anchor.id } } }, [
    { type: 'photo', image: 'https://example.org/image.jpg?size=large' },
    { type: 'video', videos: [1, 3, 2].map(bitrate => ({
      bitrate, content_type: 'video/mp4', url: 'https://example.org/' + bitrate,
    })) },
  ]);
  assert.equal(res.files[0].name, 'twitter-status-123-1.jpg');
  assert.equal(res.files[1].req.url, 'https://example.org/3');
});

test('pasted posts without attachments report the existing error', async () => {
  await assert.rejects(resolve({ url: 'https://twitter.com/example/status/123' }, []), /no media found/);
});
