module.exports = {
  preset: 'react-native',
  // The native build trees are several GB; crawling them makes Jest re-scan
  // the whole project after every watchman recrawl.
  roots: ['<rootDir>/__tests__', '<rootDir>/src'],
  modulePathIgnorePatterns: [
    '<rootDir>/macos/',
    '<rootDir>/android/',
    '<rootDir>/ios/',
    '<rootDir>/build/',
  ],
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};
