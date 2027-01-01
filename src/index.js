import { TwitterDL } from 'twitter-downloader';

// pic: https://twitter.com/JayPlayDota/status/1722130386980085783
// gif: https://twitter.com/JayPlayDota/status/1716726244371579150
// video: https://twitter.com/bbcchinese/status/1734145541599383880
gopeed.events.onResolve(async (ctx) => {
  const url = new URL(ctx.req.url);
  if (url.host === 'x.com') {
    url.host = 'twitter.com';
  }
  const resp = await resolveTweet(url);
  if (resp.status != 'success') {
    throw new MessageError(resp.message);
  }
  const result = resp.result;
  gopeed.logger.debug('media', JSON.stringify(result));
  if (result.media.length == 0) {
    throw new MessageError('no media found');
  }
  const name = `twitter-status-${result.id}`;
  ctx.res = {
    name,
    files: result.media.map((media, index) => {
      if (media.type == 'photo') {
        return {
          name: `${name}-${index + 1}.${resolveSuffixByUrl(media.image)}`,
          req: {
            url: media.image,
          },
        };
      } else {
        const bestQualityVideo = media.videos.sort((a, b) => b.bitrate - a.bitrate)[0];
        return {
          name: `${name}-${index + 1}.${resolveSuffixByContentType(bestQualityVideo.content_type)}`,
          req: {
            url: bestQualityVideo.url,
          },
        };
      }
    }),
  };
});

function resolveSuffixByUrl(url) {
  const u = new URL(url);
  const path = u.pathname.split('/');
  const filename = path[path.length - 1];
  const filenameParts = filename.split('.');
  return filenameParts[filenameParts.length - 1];
}

function resolveSuffixByContentType(contentType) {
  const parts = contentType.split('/');
  return parts[parts.length - 1];
}

// Only the pinned downloader can distinguish empty metadata from GraphQL
// access errors. Never decide whether to send a post ID based on error text.
async function resolveTweet(url) {
  const response = await TwitterDL(url.toString(), { cookie: gopeed.settings.cookie?.trim() });
  if (response.status !== 'error' || response.missingMetadata !== true) return response;

  const unavailable = { status: 'error', message: 'Tweet metadata unavailable. Check whether the post is public.' };
  const match = /^\/(?:\w+|i\/web)\/status\/(\d{1,20})(?:\/(?:photo|video)\/[1-9]\d*)?\/?$/.exec(url.pathname);
  if (url.hostname !== 'twitter.com' || !match) return unavailable;
  const setting = gopeed.settings.publicFallback;
  if (setting !== true && setting !== 'true' && setting !== 1 && setting !== '1') {
    return {
      status: 'error',
      message: response.message + ' For public posts, you can enable Public post fallback (FxTwitter) in settings.',
    };
  }

  // Only the public status ID leaves the resolver. No URL parameters, X
  // credentials or API headers should be sent to the fallback or the CDN.
  const id = match[1];
  try {
    const res = await fetch('https://api.fxtwitter.com/2/status/' + id, { credentials: 'omit', redirect: 'error' });
    if (res.status !== 200) return unavailable;
    const data = await res.json();
    const tweet = data.status;
    if (data.code !== 200 || tweet?.id !== id || !Array.isArray(tweet.media?.all)) return unavailable;

    const media = [];
    for (const item of tweet.media.all) {
      if (
        item?.type === 'photo' &&
        typeof item.url === 'string' &&
        /^https:\/\/pbs\.twimg\.com\/[^?#\s]+\.(?:jpe?g|png|webp)(?:\?[^#\s]*)?$/i.test(item.url)
      ) {
        media.push({ type: 'photo', image: item.url });
      } else if (['video', 'gif', 'animated_gif'].includes(item?.type)) {
        const formats = Array.isArray(item.formats) ? item.formats : [];
        const videos = formats
          .concat({ url: item.url, bitrate: -1 })
          .filter(
            (v) =>
              v &&
              typeof v.url === 'string' &&
              /^https:\/\/video\.twimg\.com\/[^?#\s]+\.mp4(?:\?[^#\s]*)?$/i.test(v.url)
          )
          .map((v) => ({ url: v.url, bitrate: Number(v.bitrate) || 0, content_type: 'video/mp4' }));
        if (videos.length) media.push({ type: item.type, videos });
      }
    }
    if (media.length) return { status: 'success', result: { id, media } };
  } catch {
    // Keep the failure actionable without exposing the underlying response.
  }
  return unavailable;
}
