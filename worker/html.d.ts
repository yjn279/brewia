// wrangler は .html を文字列として取り込む。
declare module '*.html' {
  const content: string;
  export default content;
}
