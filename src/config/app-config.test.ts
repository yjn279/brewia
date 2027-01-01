import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import storeJson from '../../store.config.json';
import { SITE_URL } from '../server';

const root = join(__dirname, '../..');
const { privacyPolicyUrl, supportUrl, screenshots } = storeJson.apple.info.ja;

describe('App Store の掲載情報', () => {
  it('登録した画像が実在する', () => {
    for (const path of Object.values(screenshots).flat()) expect(existsSync(join(root, path))).toBe(true);
  });

  it('プライバシーポリシーとサポートの URL は、アプリが開くものと同じで、公開ページがある', () => {
    expect(supportUrl).toBe(SITE_URL);
    expect(privacyPolicyUrl).toBe(`${SITE_URL}privacy/`);
    for (const url of [supportUrl, privacyPolicyUrl]) expect(existsSync(join(root, 'site', new URL(url).pathname, 'index.html'))).toBe(true);
    expect(readFileSync(join(root, 'site', new URL(supportUrl).pathname, 'index.html'), 'utf8')).toContain('<h2 id="contact">お問い合わせ</h2>');
  });
});
