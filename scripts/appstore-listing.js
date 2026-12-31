#!/usr/bin/env node
// App Store Connect の掲載情報（各言語の名前・サブタイトル・概要など）とスクリーンショットを API で登録する（GitHub Actions 用）。
// 文章は docs/store/ios/listings.json、審査へのメモは docs/store/ios/review-notes.txt、スクリーンショットは docs/store/ios/6.3inch/<ゲームの言語>-N-*.png。
// 審査への提出は SUBMIT=1 のときだけ。編集中のバージョン（「提出準備中」など）にだけ書き込む。
//
// 環境変数:
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH  App Store Connect の API キー
//   BUNDLE_ID          例: jp.techgym.fortune
//   TEXT=0             文章を登録しない（既定は登録する）
//   SCREENSHOTS=0      スクリーンショットを登録しない（既定は登録する）
//   ONLY=ja,en-US      この言語だけ（App Store のロケール）
//   SCREENSHOT_TYPE    既定 APP_IPHONE_61（「Dynamic Island 搭載 iPhone（中型ディスプレイ）」の欄、1206×2622）
//   DRY_RUN=1          読むだけで書き込まない
//   SUBMIT=1           登録のあと、このバージョンのビルドを選んで審査に提出する
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const API = 'https://api.appstoreconnect.apple.com/v1';
const env = process.env;
const DRY = env.DRY_RUN === '1';
const ONLY = env.ONLY ? env.ONLY.split(',').map((s) => s.trim()).filter(Boolean) : null;
const TYPE = env.SCREENSHOT_TYPE || 'APP_IPHONE_61';
const SHOT_DIR = path.join(ROOT, 'docs/store/ios/6.3inch');
const listings = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/store/ios/listings.json'), 'utf8'));
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'ES256', kid: env.ASC_KEY_ID, typ: 'JWT' })}.${b64({ iss: env.ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' })}`;
  const sig = crypto.sign('sha256', Buffer.from(data), { key: fs.readFileSync(env.ASC_KEY_PATH, 'utf8'), dsaEncoding: 'ieee-p1363' });
  return `${data}.${sig.toString('base64url')}`;
}

async function call(method, p, body) {
  if (DRY && method !== 'GET') { console.log(`  (DRY_RUN) ${method} ${p}`); return { data: { id: 'dry', attributes: {} } }; }
  const res = await fetch(p.startsWith('http') ? p : API + p, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status}: ${text.slice(0, 1500)}`);
  return text ? JSON.parse(text) : {};
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const app = (await call('GET', `/apps?filter[bundleId]=${env.BUNDLE_ID}`)).data.find((a) => a.attributes.bundleId === env.BUNDLE_ID);
  if (!app) throw new Error(`App Store Connect に ${env.BUNDLE_ID} のアプリがありません`);
  console.log(`アプリ: ${app.attributes.name}（${app.id}）`);

  // 編集できるバージョン（まだ公開・審査中でないもの）
  const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];
  const versions = (await call('GET', `/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=20`)).data;
  const ver = versions.find((v) => EDITABLE.includes(v.attributes.appStoreState || v.attributes.appVersionState));
  if (!ver) throw new Error(`編集できるバージョンがありません（${versions.map((v) => `${v.attributes.versionString}:${v.attributes.appStoreState}`).join(', ')}）`);
  console.log(`バージョン: ${ver.attributes.versionString}（${ver.attributes.appStoreState}）`);
  if (ver.attributes.versionString !== version) {
    // 1.0 のままだと、アプリの Version（package.json）のビルドを選べない
    await call('PATCH', `/appStoreVersions/${ver.id}`, { data: { type: 'appStoreVersions', id: ver.id, attributes: { versionString: version } } });
    console.log(`  バージョンの番号を ${ver.attributes.versionString} → ${version} に変更`);
  }

  // 審査へのメモ（App Review に関する情報の「メモ」）。docs/store/ios/review-notes.txt
  const notesFile = path.join(ROOT, 'docs/store/ios/review-notes.txt');
  if (env.TEXT !== '0' && fs.existsSync(notesFile)) {
    const notes = fs.readFileSync(notesFile, 'utf8').trim();
    if (notes.length > 4000) throw new Error(`審査へのメモが ${notes.length} 文字あります（4000 文字まで）`);
    const attrs = { notes, demoAccountRequired: false };
    const rd = (await call('GET', `/appStoreVersions/${ver.id}/appStoreReviewDetail`).catch(() => ({}))).data;
    if (rd) await call('PATCH', `/appStoreReviewDetails/${rd.id}`, { data: { type: 'appStoreReviewDetails', id: rd.id, attributes: attrs } });
    else await call('POST', '/appStoreReviewDetails', { data: { type: 'appStoreReviewDetails', attributes: attrs, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: ver.id } } } } });
    console.log(`審査へのメモを登録（${notes.length} 文字。ログイン不要）`);
  }

  const infos = (await call('GET', `/apps/${app.id}/appInfos`)).data;
  const info = infos.find((i) => !['READY_FOR_SALE', 'REPLACED_WITH_NEW_INFO'].includes(i.attributes.appStoreState || i.attributes.state)) || infos[0];

  const infoLocs = (await call('GET', `/appInfos/${info.id}/appInfoLocalizations?limit=50`)).data;
  const verLocs = (await call('GET', `/appStoreVersions/${ver.id}/appStoreVersionLocalizations?limit=50`)).data;
  const errors = [];

  for (const [locale, L] of Object.entries(listings)) {
    if (ONLY && !ONLY.includes(locale)) continue;
    console.log(`\n[${locale}] ${L.name}`);
    try {
      let vloc = verLocs.find((l) => l.attributes.locale === locale);
      if (env.TEXT !== '0') {
        const ia = pick(L, ['name', 'subtitle', 'privacyPolicyUrl']);
        const il = infoLocs.find((l) => l.attributes.locale === locale);
        if (il) await call('PATCH', `/appInfoLocalizations/${il.id}`, { data: { type: 'appInfoLocalizations', id: il.id, attributes: ia } });
        else await call('POST', '/appInfoLocalizations', { data: { type: 'appInfoLocalizations', attributes: { locale, ...ia }, relationships: { appInfo: { data: { type: 'appInfos', id: info.id } } } } });
        const va = pick(L, ['description', 'keywords', 'promotionalText', 'supportUrl', 'marketingUrl']);
        // App 情報の言語を作ると、バージョン側の同じ言語も自動で作られるので、読み直す
        if (!vloc && !DRY) vloc = (await call('GET', `/appStoreVersions/${ver.id}/appStoreVersionLocalizations?limit=50`)).data.find((l) => l.attributes.locale === locale);
        if (vloc) await call('PATCH', `/appStoreVersionLocalizations/${vloc.id}`, { data: { type: 'appStoreVersionLocalizations', id: vloc.id, attributes: va } });
        else vloc = (await call('POST', '/appStoreVersionLocalizations', { data: { type: 'appStoreVersionLocalizations', attributes: { locale, ...va }, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: ver.id } } } } })).data;
        console.log('  文章: 名前・サブタイトル・概要・キーワード・プロモーション用テキスト・URL を登録');
      }
      if (env.SCREENSHOTS !== '0') {
        if (!vloc) throw new Error('この言語のバージョン情報がまだないので、先に文章を登録してください（TEXT=1）');
        await uploadShots(vloc.id, L.screenshots);
      }
    } catch (e) {
      console.log(`  エラー: ${e.message}`);
      errors.push(locale);
    }
  }
  if (errors.length) { console.log(`\n::error::失敗した言語: ${errors.join(', ')}`); process.exit(1); }
  if (env.SUBMIT === '1') await submit(app, ver);
  else console.log('\n完了。審査への提出は App Store Connect で行ってください');
}

// 審査に提出する（SUBMIT=1 のときだけ）：このバージョン番号の、処理の終わった最新のビルドを選んで提出する。
// 年齢制限・App のプライバシー・コンテンツの権利・連絡先など、画面で済ませる項目が残っていると Apple に断られる（理由を表示する）
async function submit(app, ver) {
  let build = null;
  for (let i = 0; i < 60 && !build; i++) {
    const builds = (await call('GET', `/builds?filter[app]=${app.id}&filter[preReleaseVersion.version]=${version}&sort=-uploadedDate&limit=5`)).data;
    build = builds.find((b) => b.attributes.processingState === 'VALID');
    if (!build) {
      console.log(`  バージョン ${version} のビルドの処理を待っています（${builds.map((b) => `${b.attributes.version}:${b.attributes.processingState}`).join(', ') || 'まだなし'}）`);
      await sleep(30000);
    }
  }
  if (!build) throw new Error(`バージョン ${version} の使えるビルドが App Store Connect にありません`);
  if (build.attributes.usesNonExemptEncryption === null || build.attributes.usesNonExemptEncryption === undefined) {
    await call('PATCH', `/builds/${build.id}`, { data: { type: 'builds', id: build.id, attributes: { usesNonExemptEncryption: false } } }).catch(() => {});
  }
  await call('PATCH', `/appStoreVersions/${ver.id}/relationships/build`, { data: { type: 'builds', id: build.id } });
  console.log(`ビルド ${build.attributes.version} を選択`);
  // 前回の作りかけの提出があれば使う
  const open = (await call('GET', `/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW&limit=5`)).data;
  const rs = open[0] || (await call('POST', '/reviewSubmissions', { data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: app.id } } } } })).data;
  const items = (await call('GET', `/reviewSubmissions/${rs.id}/items`)).data;
  if (!items.length) await call('POST', '/reviewSubmissionItems', { data: { type: 'reviewSubmissionItems', relationships: { reviewSubmission: { data: { type: 'reviewSubmissions', id: rs.id } }, appStoreVersion: { data: { type: 'appStoreVersions', id: ver.id } } } } });
  await call('PATCH', `/reviewSubmissions/${rs.id}`, { data: { type: 'reviewSubmissions', id: rs.id, attributes: { submitted: true } } });
  console.log(`\n審査に提出しました（バージョン ${version}、ビルド ${build.attributes.version}）`);
}

async function uploadShots(vlocId, lang) {
  const files = fs.readdirSync(SHOT_DIR).filter((f) => f.startsWith(`${lang}-`) && f.endsWith('.png')).sort();
  if (!files.length) throw new Error(`${SHOT_DIR} に ${lang}- のスクリーンショットがありません`);
  const sets = (await call('GET', `/appStoreVersionLocalizations/${vlocId}/appScreenshotSets`)).data;
  let set = sets.find((s) => s.attributes.screenshotDisplayType === TYPE);
  if (set) {
    // 同じ欄の古いスクリーンショットは消してから入れ直す（ほかの欄には触らない）
    for (const s of (await call('GET', `/appScreenshotSets/${set.id}/appScreenshots`)).data) await call('DELETE', `/appScreenshots/${s.id}`);
  } else {
    set = (await call('POST', '/appScreenshotSets', { data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: TYPE }, relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: vlocId } } } } })).data;
  }
  for (const f of files) {
    const buf = fs.readFileSync(path.join(SHOT_DIR, f));
    const shot = (await call('POST', '/appScreenshots', { data: { type: 'appScreenshots', attributes: { fileName: f, fileSize: buf.length }, relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } } } })).data;
    if (DRY) continue;
    for (const op of shot.attributes.uploadOperations) {
      const headers = Object.fromEntries((op.requestHeaders || []).map((h) => [h.name, h.value]));
      const res = await fetch(op.url, { method: op.method, headers, body: buf.subarray(op.offset, op.offset + op.length) });
      if (!res.ok) throw new Error(`${f} の送信に失敗: ${res.status}`);
    }
    const md5 = crypto.createHash('md5').update(buf).digest('hex');
    await call('PATCH', `/appScreenshots/${shot.id}`, { data: { type: 'appScreenshots', id: shot.id, attributes: { uploaded: true, sourceFileChecksum: md5 } } });
    // 画像の処理が終わるのを待つ（失敗したら理由を出す）
    for (let i = 0; i < 30; i++) {
      const st = (await call('GET', `/appScreenshots/${shot.id}`)).data.attributes.assetDeliveryState || {};
      if (st.state === 'COMPLETE') break;
      if (st.state === 'FAILED') throw new Error(`${f} が受け付けられませんでした: ${JSON.stringify(st.errors || [])}`);
      await sleep(2000);
    }
    console.log(`  スクリーンショット: ${f}`);
  }
}

main().catch((e) => { console.error(`::error::${e.message}`); process.exit(1); });
