module.exports = {
  dependencies: {
    // iOS/Android only; macOS uses react-native-file-access instead.
    '@kesha-antonov/react-native-background-downloader': {
      platforms: {
        macos: null,
      },
    },
  },
};
