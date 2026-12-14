// Google Play のストア掲載画像（と、指定すれば掲載文）を Google Play Developer API で登録する。
// GitHub Actions（.github/workflows/play-listing.yml）から実行する。依存パッケージなし（Node 20 以降）。
//
//   PLAY_SERVICE_ACCOUNT_JSON  サービスアカウントの JSON 鍵（GitHub Secrets）
//   PACKAGE_NAME               例: jp.techgym.fortune
//   UPLOAD_TEXT=1              docs/store/listings/listings.json の掲載文も登録する
//   ONLY=ja-JP,en-US           一部の言語だけ登録する
//   DRY_RUN=1                  API には送らず、送る内容だけ表示する
//
// 画像の置き場所：docs/store/play/<言語コード>/screenshots/*.jpg（名前順）と feature-graphic.png
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'docs/store/play');
const PKG = process.env.PACKAGE_NAME || 'jp.techgym.fortune';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`;
const UPLOAD = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PKG}`;
const DRY = process.env.DRY_RUN === '1';
const only = (process.env.ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);

async function token() {
  const key = JSON.parse(process.env.PLAY_SERVICE_ACCOUNT_JSON);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const body = b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(key.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('アクセストークンを取得できませんでした: ' + JSON.stringify(j));
  console.log(`サービスアカウント: ${key.client_email}`);
  return j.access_token;
}

let TOKEN = '';
async function call(method, url, body, type = 'application/json') {
  if (DRY) { console.log('  [dry-run]', method, url.replace(/^https:\/\/[^/]+/, '')); return {}; }
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(body ? { 'Content-Type': type } : {}) },
    body: body ? (type === 'application/json' ? JSON.stringify(body) : body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) {
    const err = new Error(`${method} ${url} → ${r.status}\n${text}`);
    err.status = r.status; err.text = text;
    throw err;
  }
  return text ? JSON.parse(text) : {};
}

(async () => {
  const langs = fs.readdirSync(DIR).filter((d) => fs.statSync(path.join(DIR, d)).isDirectory()).filter((d) => !only.length || only.includes(d)).sort();
  const texts = process.env.UPLOAD_TEXT === '1' ? JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/store/listings/listings.json'), 'utf8')) : null;
  if (!DRY) TOKEN = await token();
  const edit = await call('POST', `${API}/edits`, {});
  const id = DRY ? 'EDIT' : edit.id;
  console.log(`編集を開始しました（${PKG}）`);

  for (const lang of langs) {
    console.log(`\n■ ${lang}`);
    if (texts && texts[lang]) {
      const t = texts[lang];
      await call('PUT', `${API}/edits/${id}/listings/${lang}`, { language: lang, title: t.title, shortDescription: t.short, fullDescription: t.full });
      console.log('  掲載文を登録');
    }
    const shots = path.join(DIR, lang, 'screenshots');
    if (fs.existsSync(shots)) {
      await call('DELETE', `${API}/edits/${id}/listings/${lang}/phoneScreenshots`);
      const files = fs.readdirSync(shots).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort();
      for (const f of files) {
        await call('POST', `${UPLOAD}/edits/${id}/listings/${lang}/phoneScreenshots?uploadType=media`, fs.readFileSync(path.join(shots, f)), /\.png$/i.test(f) ? 'image/png' : 'image/jpeg');
      }
      console.log(`  スクリーンショット ${files.length} 枚`);
    }
    const fg = path.join(DIR, lang, 'feature-graphic.png');
    if (fs.existsSync(fg)) {
      await call('DELETE', `${API}/edits/${id}/listings/${lang}/featureGraphic`);
      await call('POST', `${UPLOAD}/edits/${id}/listings/${lang}/featureGraphic?uploadType=media`, fs.readFileSync(fg), 'image/png');
      console.log('  フィーチャーグラフィック');
    }
  }

  // 審査に自動で送れない状態のアプリでは、変更を「審査に送信されていない変更」として保存する
  try {
    await call('POST', `${API}/edits/${id}:commit`);
  } catch (e) {
    if (!/changesNotSentForReview/.test(e.text || '')) throw e;
    await call('POST', `${API}/edits/${id}:commit?changesNotSentForReview=true`);
    console.log('\n（Play Console の「公開の概要」から、変更を審査に送信してください）');
  }
  console.log('\n完了しました。Play Console の「ストアの掲載情報」で確認してください。');
})().catch((e) => { console.error('\nエラー:', e.message); process.exit(1); });
