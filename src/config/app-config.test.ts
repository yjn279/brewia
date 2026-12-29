import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import appJson from '../../app.json';
import packageJson from '../../package.json';
import storeJson from '../../store.config.json';
import easJson from '../../eas.json';
import { SITE_URL } from '../server';
import { themes } from '../theme/tokens';

describe('app.json', () => {
  const { expo } = appJson;

  it('開発サーバーが生成するルートの型に依存しない', () => {
    expect(expo).not.toHaveProperty('experiments.typedRoutes');
  });

  it('識別情報が揃っている', () => {
    expect(expo.name).toBe('Brewia');
    expect(expo.slug).toBe('brewia');
    expect(expo.owner).toBe('yjn279');
    expect(expo.ios.bundleIdentifier).toBe('com.yjn279.brewia');
  });

  it('Apple のチーム ID は英大文字と数字 10 字', () => {
    expect(expo.ios.appleTeamId).toMatch(/^[A-Z0-9]{10}$/);
  });

  it('版とビルド番号を持たない（正はタグと App Store Connect）', () => {
    expect(expo).not.toHaveProperty('version');
    expect(expo.ios).not.toHaveProperty('buildNumber');
    expect(packageJson).not.toHaveProperty('version');
  });

  it('iPhone 専用・縦向き固定・端末の外観設定に従う', () => {
    expect(expo.ios.supportsTablet).toBe(false);
    expect(expo.orientation).toBe('portrait');
    expect(expo.userInterfaceStyle).toBe('automatic');
  });
});

describe('ストア公開の設定', () => {
  const { expo } = appJson;
  const splash = expo.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen') as [
    string,
    { backgroundColor: string; dark: { backgroundColor: string } },
  ];

  it('暗号化の申告は不要、追跡はなし', () => {
    expect(expo.ios.config.usesNonExemptEncryption).toBe(false);
    expect(expo.ios.privacyManifests.NSPrivacyTracking).toBe(false);
  });

  it('ログインした人の名前・利用者の番号・記録を、本人に結び付け、App の機能のためだけに預かると申告する', () => {
    expect(expo.ios.privacyManifests.NSPrivacyCollectedDataTypes).toEqual(['Name', 'UserID', 'OtherUserContent'].map((type) => ({
      NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`, NSPrivacyCollectedDataTypeLinked: true, NSPrivacyCollectedDataTypeTracking: false,
      NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
    })));
  });

  it('「Apple でサインイン」を使う権限を付ける', () => {
    expect(expo.ios.usesAppleSignIn).toBe(true);
  });

  it('Google のクライアント ID がある', () => {
    expect(expo.extra.googleClientId).toMatch(/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/);
  });

  it('Face ID を使わない', () => {
    expect(expo.plugins).toContainEqual(['expo-secure-store', { faceIDPermission: false }]);
  });

  it('カメラと写真を使うわけを日本語で伝え、マイクは使わない', () => {
    const [, permissions] = expo.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-image-picker') as [string, Record<string, unknown>];
    expect(permissions).toEqual({ cameraPermission: expect.stringMatching(/[ぁ-ん]/), photosPermission: expect.stringMatching(/[ぁ-ん]/), microphonePermission: false });
  });

  it('アイコンが、明るい表示・暗い表示・色合いを合わせた表示の 3 つある', () => {
    expect(expo.ios.icon).toEqual({ light: './assets/icon.png', dark: './assets/icon-dark.png', tinted: './assets/icon-tinted.png' });
  });

  it('スプラッシュの背景色が、画面の背景色に合っている', () => {
    expect(splash[1].backgroundColor).toBe(themes.light.colors.background);
    expect(splash[1].dark.backgroundColor).toBe(themes.dark.colors.background);
  });
});

describe('App Store のスクリーンショット', () => {
  const root = join(__dirname, '../..');

  it('登録した画像が実在する', () => {
    for (const paths of Object.values(storeJson.apple.info.ja.screenshots)) {
      expect(paths.length).toBeGreaterThanOrEqual(5);
      expect(paths.length).toBeLessThanOrEqual(10);
      for (const path of paths) expect(existsSync(join(root, path))).toBe(true);
    }
  });
});

describe('eas.json', () => {
  it('提出の設定だけを持ち、build の節を持たない', () => {
    expect(easJson.cli.appVersionSource).toBe('local');
    expect(easJson).not.toHaveProperty('build');
    expect(easJson.submit.production.ios).toBeDefined();
  });
  it('提出先のアプリの ID は数字の文字列', () => {
    expect(easJson.submit.production.ios.ascAppId).toMatch(/^[0-9]+$/);
  });
});

describe('公開ページ', () => {
  const root = join(__dirname, '../..');
  const { privacyPolicyUrl, supportUrl } = storeJson.apple.info.ja;
  const privacy = new URL(privacyPolicyUrl);
  const support = new URL(supportUrl);

  it('App Store に出すプライバシーポリシーとサポートの URL は、アプリが開くものと同じ https', () => {
    expect(support.protocol).toBe('https:');
    expect(supportUrl).toBe(SITE_URL);
    expect(privacyPolicyUrl).toBe(`${SITE_URL}privacy/`);
  });

  it('App Store に出る名前は Brewia', () => {
    expect(storeJson.apple.info.ja.title).toBe('Brewia');
  });

  it('URL の道筋が site/ の中のページに対応している', () => {
    for (const url of [privacy, support]) {
      expect(url.pathname.endsWith('/')).toBe(true);
      expect(existsSync(join(root, 'site', url.pathname, 'index.html'))).toBe(true);
    }
  });

  it('サポートのページに、マイページの「お問い合わせ」が開く見出しがある', () => {
    expect(readFileSync(join(root, 'site', support.pathname, 'index.html'), 'utf8')).toContain('<h2 id="contact">お問い合わせ</h2>');
  });

  it('明暗の色と面の丸みが、アプリと一致する', () => {
    const css = readFileSync(join(root, 'site/style.css'), 'utf8');
    const pages = ['', 'privacy', 'r'].map((name) => readFileSync(join(root, 'site', name, 'index.html'), 'utf8'));
    const names = {
      bg: 'background', surface: 'surface', text: 'text', muted: 'textMuted', separator: 'separator', primary: 'primary', 'on-primary': 'onPrimary', accent: 'accent',
    } as const;
    const blocks = { light: /^:root\{color-scheme:light dark;([^}]+)\}$/m, dark: /^@media\(prefers-color-scheme:dark\)\{:root\{([^}]+)\}\}$/m };
    for (const scheme of ['light', 'dark'] as const) {
      const { colors } = themes[scheme];
      const actual = Object.fromEntries([...css.match(blocks[scheme])![1].matchAll(/--([a-z-]+):(#[0-9A-F]{6})/g)].map(([, name, color]) => [name, color]));
      expect(actual).toEqual(Object.fromEntries(Object.entries(names).map(([name, key]) => [name, colors[key]])));
      for (const page of pages) expect(page).toContain(`<meta name="theme-color" content="${colors.background}" media="(prefers-color-scheme: ${scheme})">`);
    }
    expect([...css.matchAll(/border-radius:([^;}]+)/g)].map(([, value]) => value)).toEqual([themes.light.radius.surface, themes.light.radius.full].map((radius) => `${radius}px`));
  });

  it('見た目を site/style.css だけから読む', () => {
    for (const url of [support, privacy]) {
      const page = readFileSync(join(root, 'site', url.pathname, 'index.html'), 'utf8');
      const sheets = [...page.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, href]) => new URL(href, url).href);
      expect(sheets).toEqual([new URL('style.css', support).href]);
      expect(page).not.toMatch(/<style|<script|<img|@import/);
    }
  });
});
