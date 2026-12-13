import {isAllowedEmbedRequest} from '@/components/anilist/playerScripts';

const embed =
  'https://vixcloud.cc/embed/328381?token=8f37304e&expires=1802383200';
const media =
  'https://au-d1-01.vix-content.net/download/3/1/ae/1ae9b9f4/1080p.mp4?token=zXSaah&expires=1797286969';

test('allows the VixCloud embed navigation', () => {
  expect(isAllowedEmbedRequest(embed, embed)).toBe(true);
  expect(isAllowedEmbedRequest(`${embed}&foo=1`, embed)).toBe(true);
});

test('rejects a different embed', () => {
  expect(
    isAllowedEmbedRequest(
      'https://vixcloud.cc/embed/999999?token=other',
      embed,
    ),
  ).toBe(false);
  expect(isAllowedEmbedRequest('https://evil.example/embed/328381', embed)).toBe(
    false,
  );
});

test('allows the direct signed MP4 document', () => {
  expect(isAllowedEmbedRequest(media, media)).toBe(true);
  expect(isAllowedEmbedRequest(`${media}&range=0-`, media)).toBe(true);
});

test('allows the server stream proxy document', () => {
  const proxy = 'http://127.0.0.1:5000/anime/stream/0f8fad5b.mp4';
  expect(isAllowedEmbedRequest(proxy, proxy)).toBe(true);
  expect(isAllowedEmbedRequest(`${proxy}?x=1`, proxy)).toBe(true);
  expect(
    isAllowedEmbedRequest(
      'http://127.0.0.1:5000/anime/stream/other.mp4',
      proxy,
    ),
  ).toBe(false);
  expect(isAllowedEmbedRequest('http://127.0.0.1:5000/get_anime', proxy)).toBe(
    false,
  );
});

test('rejects other media files', () => {
  expect(
    isAllowedEmbedRequest(
      'https://au-d1-01.vix-content.net/download/3/1/ae/other/1080p.mp4',
      media,
    ),
  ).toBe(false);
  expect(isAllowedEmbedRequest('https://evil.example/1080p.mp4', media)).toBe(
    false,
  );
});
