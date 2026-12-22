// App Store Connect API で、このアプリのビルドを調べる。環境変数 ASC_KEY_ID・ASC_ISSUER_ID・ASC_KEY_PATH が要る。
//   node scripts/asc.mjs next-build              次に使うビルド番号（全ビルドの最大 + 1）を出す
//   node scripts/asc.mjs wait <version> <build>  ビルドの処理が VALID になるまで待つ
import { Buffer } from 'node:buffer';
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { setTimeout } from 'node:timers/promises';

const WAIT_MINUTES = 30;

/** 要求ごとに作る、10 分だけ有効な ES256 の JWT。 */
function createToken() {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = [
    encode({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' }),
    encode({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' }),
  ].join('.');
  const key = createPrivateKey(readFileSync(process.env.ASC_KEY_PATH));
  return `${unsigned}.${sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

async function getAll(path) {
  const items = [];
  for (let next = path; next; ) {
    const response = await fetch(new URL(next, 'https://api.appstoreconnect.apple.com'), {
      headers: { Authorization: `Bearer ${createToken()}` },
    });
    if (!response.ok) throw new Error(`GET ${next} -> ${response.status}\n${await response.text()}`);
    const page = await response.json();
    items.push(...page.data);
    next = page.links.next;
  }
  return items;
}

async function findAppId() {
  const { bundleIdentifier } = JSON.parse(readFileSync(new URL('../app.json', import.meta.url))).expo.ios;
  const apps = await getAll(`/v1/apps?filter[bundleId]=${bundleIdentifier}`);
  const app = apps.find(({ attributes }) => attributes.bundleId === bundleIdentifier);
  if (!app) throw new Error(`${bundleIdentifier} のアプリが App Store Connect にありません`);
  return app.id;
}

async function nextBuild() {
  const builds = await getAll(`/v1/builds?filter[app]=${await findAppId()}&limit=200`);
  const numbers = builds.map(({ attributes }) => Number(attributes.version));
  if (!numbers.every(Number.isSafeInteger)) throw new Error(`整数でないビルド番号があります: ${numbers}`);
  return Math.max(0, ...numbers) + 1;
}

async function waitUntilValid(version, build) {
  const path = `/v1/builds?filter[app]=${await findAppId()}&filter[preReleaseVersion.version]=${version}&filter[version]=${build}`;
  for (const deadline = Date.now() + WAIT_MINUTES * 60_000; Date.now() < deadline; await setTimeout(30_000)) {
    const state = (await getAll(path))[0]?.attributes.processingState;
    if (state === 'VALID') return;
    if (state === 'FAILED' || state === 'INVALID') throw new Error(`ビルド ${build} の処理が ${state} で終わりました`);
  }
  throw new Error(`ビルド ${build} の処理が ${WAIT_MINUTES} 分以内に終わりませんでした`);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'next-build') console.log(await nextBuild());
else if (command === 'wait') await waitUntilValid(...args);
else throw new Error(`知らないコマンドです: ${command}`);
