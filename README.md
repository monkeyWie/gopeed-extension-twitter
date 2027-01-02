# Gopeed Twitter Extension

Twitter media download with [Gopeed](https://gopeed.com), support video, gif, image, etc.

On X and Twitter, click the Gopeed icon below a media post to select attachments. Browser buttons require Gopeed 2.1.0+ and the Gopeed browser extension 2.0.0+. Pasting links in Gopeed still works.

## Install

Open the `Gopeed` extension page, enter `https://github.com/monkeyWie/gopeed-extension-twitter`, and click install.

## Usage

Create task with twitter status url, and click `Download` button, then the media will be resolved and ready to download.

![](image/create.gif)

### Config cookie

To download sensitive or nsfw content, need to config cookie, you can refer to [How to get twitter cookie](https://github.com/TobyG74/twitter-downloader?tab=readme-ov-file#how-to-get-cookie).

### Optional fallback for missing tweet metadata

The normal downloader runs first. It reads the ID after `/status/` so handles beginning with digits work without a third-party lookup. If X returns an empty post (`Tweet not found!`) or omits the metadata needed to read `reply_count`, **Public post fallback (FxTwitter)** can try to recover media from a public post. It is off by default. Explicit access restrictions, rate limits and other request errors do not trigger the fallback.

Enabling this option sends the numeric post ID to `api.fxtwitter.com`. This third party can see your IP address. The extension cannot tell whether the post is private before sending its ID, so leave this off if you handle private links. It does not forward the original URL or your X cookie. Only matching post IDs and X media hosts are accepted.

## Useful Links

- [How to develop a gopeed extension](https://docs.gopeed.com/dev-extension.html)

## Development

Use Node.js 22.12+ and pnpm 10. Rspack emits `dist/index.js`. The optional smoke test resolves a live public URL with Gopeed. Set `GOPEED_CLI` to use a local binary.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm smoke "https://x.com/JayPlayDota/status/1722130386980085783"
```

The pnpm patch for `twitter-downloader@1.1.5` extracts the status ID and marks missing metadata before the dependency discards the original response. Review this distinction when upgrading the dependency. Run the tests against the rebuilt bundle.
