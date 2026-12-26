const { getDefaultConfig } = require('expo/metro-config');
const { licensesOf } = require('./scripts/licenses');

const config = getDefaultConfig(__dirname);
const { customSerializer } = config.serializer;

// アプリに入る部品の著作権表示を、バンドルに __LICENSES__ として足す。読むのは src/app/licenses.tsx。
config.serializer.customSerializer = (entryPoint, preModules, graph, options) => {
  const code = `var __LICENSES__=${JSON.stringify(licensesOf([...preModules.map(({ path }) => path), ...graph.dependencies.keys()]))};`;
  const licenses = {
    path: '__licenses__', dependencies: new Map(), inverseDependencies: new Set(), getSource: () => Buffer.from(code),
    output: [{ type: 'js/script/virtual', data: { code, lineCount: 1, map: [] } }],
  };
  return customSerializer(entryPoint, [...preModules, licenses], graph, options);
};

module.exports = config;
