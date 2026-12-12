module.exports = {
  preset: 'react-native',
  // Lets tests import pure helpers from ../worker/src (Babel helpers resolve here).
  modulePaths: ['<rootDir>/node_modules'],
};
