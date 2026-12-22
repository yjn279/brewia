// jest で .html を、wrangler と同じく文字列として取り込む。
module.exports = {
  process(source) {
    return { code: `module.exports = ${JSON.stringify(source)};` };
  },
};
