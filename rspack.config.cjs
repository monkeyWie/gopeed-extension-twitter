const GopeedPlugin = require('@gopeed/rspack-plugin');

module.exports = {
  target: 'web',
  entry: './src/index.js',
  output: { filename: 'index.js', iife: true },
  devtool: false,
  module: {
    rules: [
      {
        test: /\.[cm]?js$/,
        // Gopeed supports async functions but cannot parse async generators.
        loader: 'builtin:swc-loader',
        options: { jsc: { target: 'es2017' } },
      },
    ],
  },
  optimization: { splitChunks: false, runtimeChunk: false },
  plugins: [new GopeedPlugin()],
};
