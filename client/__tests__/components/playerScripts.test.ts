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

test('allows the VixCloud HLS playlist document', () => {
  const hls =
    'https://vixcloud.cc/playlist/328381?ub=1&token=abc&expires=1802385907&h=1';
  expect(isAllowedEmbedRequest(hls, hls)).toBe(true);
  expect(
    isAllowedEmbedRequest(
      'https://vixcloud.cc/playlist/999999?ub=1&token=abc',
      hls,
    ),
  ).toBe(false);
  expect(isAllowedEmbedRequest('https://evil.example/playlist/328381', hls)).toBe(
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
