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
