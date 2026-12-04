module.exports = {
  preset: 'react-native',
  // The native build trees are several GB; crawling them makes Jest re-scan
  // the whole project after every watchman recrawl.
  roots: ['<rootDir>/__tests__', '<rootDir>/src'],
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};
