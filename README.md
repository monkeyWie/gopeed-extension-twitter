# Gopeed Twitter Extension

Twitter media download with [Gopeed](https://gopeed.com), support video, gif, image, etc.

## Install

Open the `Gopeed` extension page, enter `https://github.com/monkeyWie/gopeed-extension-twitter`, and click install.

## Usage

Create task with twitter status url, and click `Download` button, then the media will be resolved and ready to download.

![](image/create.gif)

### Config cookie

To download sensitive or nsfw content, need to config cookie, you can refer to [How to get twitter cookie](https://github.com/TobyG74/twitter-downloader?tab=readme-ov-file#how-to-get-cookie).

### Optional fallback for missing tweet metadata

If X omits the post metadata and the downloader fails while reading `reply_count`, you can enable **Public post fallback (FxTwitter)** for public posts. This setting is off by default. Once enabled, every matching failure sends the numeric post ID to `api.fxtwitter.com`, a third-party service that can see the request IP. The extension cannot tell whether the post is public before sending its ID. Leave this disabled if you handle private links. The fallback never receives your X cookie or the original link. Its download URLs must point to X media hosts. The normal resolver still runs first.

## Useful Links

- [How to develop a gopeed extension](https://docs.gopeed.com/dev-extension.html)
