# 運気を上げる（Raise Your Luck）

降ってくる **ポジティブな言葉** をタップして運気を上げる、3分間の「開運ことばエクササイズ」WEBゲームです。
**ネガティブな言葉** をタップすると即ゲームオーバー。

## 遊び方
- 舞台は高度400kmの宇宙。眼下に地球、頭上に宇宙が広がります。
- 言葉は、地球をめぐる色とりどりの**ガラスの衛星**の表面に描かれています。衛星は遠くから近づき、横を通り過ぎていきます。長い言葉は衛星に巻きついていて、衛星が自転すると少しずつ見えます。
- 「良い言葉は素通りさせずにキャッチ、悪い言葉は素通りさせて忘れよ」
  - ポジティブな言葉の衛星（幸運衛星）をタップするとキャッチ。**遠くて小さいうちにキャッチするほど高得点**（最大×3）です。
  - ネガティブな言葉に1回でも触れたらゲームオーバー。素通りさせて忘れると、少し運気が上がります（+5）。
  - ポジティブな言葉を見逃すと運気が80下がります。5回見逃すと終了です。
- スタート時の運勢は **末吉**（運気400）です。10コンボごとに得点倍率が上がります（最大×3）。運勢は大凶〜超大吉の8段階で、運気が上がるほど地球の大気の光が強くなります。
  - 運勢名は、その言語圏での言い方で表示します（日本語・繁體中文は「大吉」など、英語は「Good Luck」など）。
- 終了すると、集めた運気で今日の運勢を占います。

## 地球と宇宙
- 衛星は本物の軌道（高度400km・傾斜角51.6°・約90分で一周）を再現しています。プレイ中は**スワイプで軌道を変えられます**（左右で向き、上下で前後）。
- ゲームが終わった地点が保存され、次のスタート地点になります（最初は日本の上空）。
- 太陽と月は、**プレイしている時刻**の本当の位置で計算しています。昼夜の境目・夜景・月の満ち欠けも、その時刻のとおりに描かれます。
- 地球の昼の姿は NASA の Blue Marble、夜景は NASA の Black Marble（いずれもパブリックドメイン。three-globe 同梱の画像を使用）です。
- 雲は NASA GIBS（Global Imagery Browse Services）の衛星画像（VIIRS SNPP・VIIRS NOAA-20・MODIS Terra・MODIS Aqua の 2026年9月22日の観測、パブリックドメイン）から、雲のない地表（Blue Marble）より白く明るい部分を取り出して作りました。海氷は、NASA GIBS の海氷分布（GHRSST MUR 海氷密接度、同日）を使って雲から取り除き、地表の氷として描いています。そのため海氷の上空にあった雲は表示されません。
- 海の判定は Natural Earth（パブリックドメイン）の陸地データです。画像の読み込み前は、このデータから生成した地球を表示します。
- 星空は実在の恒星 5,044 個（6等級まで、Hipparcos 星表にもとづく）と天の川の形を、遊んでいる時刻と衛星の位置・向きから計算して描いています。データは [d3-celestial](https://github.com/ofrohn/d3-celestial)（© 2015 Olaf Frohn, BSD-3-Clause）の stars.6.json・mw.json・constellations.lines.json（星座線）を変換して使っています。

## 3分間やり抜くと
- **エクササイズ達成**となり、**徳**が1上がります。徳はクリアした回数で決まり、プレイ中の運勢とは関係ありません。
- お土産に **ラッキーカード** を1枚もらえます。カードは **1日1枚・全30枚** のコレクションで、PNG画像として保存・シェアできます。
- カードは宗教的なモチーフを使わず、自然や前向きなシンボル（朝日・虹・クローバーなど）と四字熟語でデザインしています。
- 徳が上がるごとに、言葉の衛星が通過するスピードが少しずつ速くなります（クリア1回ごとに+4%、最大+60%）。
- 徳が積まれるほど **ことばレベル**（1〜6。クリア2・5・9・14・20回で上昇）が上がり、難しい言葉（hard）や上級の言葉（expert：四字熟語など）が混ざります。落ちる速度やネガティブな言葉の割合も少しずつ上がります。

## 多言語対応（15言語）
日本語 / English / Español / Português / Deutsch / Français / Italiano / 한국어 / 繁體中文 / Bahasa Indonesia / Русский / Tiếng Việt / Türkçe / ไทย / العربية（右から左の表示に対応）

ブラウザの言語設定から自動で選ばれます。タイトル画面や遊び方ページで切り替えることもでき、`?lang=en` のように URL で指定することもできます。
言語ごとに、その言語らしい言葉のリストを用意しています（`lang/*.js`）。

## サウンド
- BGM と効果音は Web Audio API でその場で生成しています。音声ファイルは使っていません。
- ポジティブな言葉をタップすると、鈴のような「キラリン」という音が鳴ります。コンボが続くほど音程が上がります。金色の言葉ではファンファーレが鳴ります。
- 画面右上のボタンでミュートできます。

## ファイル構成
| ファイル | 内容 |
| --- | --- |
| `index.html` | ゲーム本体（タイトル・プレイ・結果） |
| `howto.html` | 遊び方ページ（カードコレクションの一覧つき） |
| `game.js` | ゲームロジック・描画・サウンド・衛星軌道 |
| `earth.js` / `earth-data.js` | 高度400kmから見た地球の描画と陸地データ |
| `astro.js` | 太陽と月の位置の計算 |
| `orbs.js` | 言葉を表面に描いたガラスの衛星 |
| `cards.js` | 30枚のラッキーカードの定義と画像生成 |
| `i18n.js` | 言語の判定と切り替え |
| `lang/*.js` | 各言語の文言と単語リスト |
| `style.css` | スタイル |
| `stars-data.js` | 実在の恒星・星座線のデータ |
| `ads.js` / `ads-config.js` / `build-info.js` | 広告（Android・iOS アプリのときだけ動く）・広告のモード・バージョン表示 |
| `android/` / `ios/` / `assets/` / `scripts/` / `package.json` / `capacitor.config.json` | Android・iOS アプリ（下記） |

Web 版はビルド不要です。静的ファイルだけで動きます。

## GitHub Pages で公開
リポジトリの **Settings → Pages** で、Source を「Deploy from a branch」、Branch を `main`、フォルダを `/ (root)` に設定します。

## ローカルで動かす
```bash
python3 -m http.server 8000
```
ブラウザで http://localhost:8000 を開きます。

## Android アプリ

[Capacitor](https://capacitorjs.com/) でゲームのファイルをアプリに同梱し、Android アプリにしています（オフラインで遊べます）。
構成は techgymjp/jet-fighter の `docs/ANDROID_PORTING.md`、techgymjp/corner-kick と同じです。

- パッケージ名: `jp.techgym.fortune`
- アプリ名: 運気を上げる（英語の端末では Raise Luck）
- 縦画面固定・全画面・プレイ中は画面を消さない
- 戻るボタン: プレイ中は一時停止（ポーズ中なら再開）、コレクションは閉じる、遊び方ではタイトルへ、タイトル・結果画面ではアプリを終了
- 別アプリに切り替えると自動で一時停止して音を止める（戻ったらポーズ画面から再開）
- シェアは Android の共有メニュー。ラッキーカードは画像のまま共有でき、共有メニューから保存もできる
- 広告（AdMob）
  - バナー: タイトル画面・遊び方・コレクション・ポーズ画面・結果画面の下中央（プレイ中は出さない）
  - 全画面広告（インタースティシャル）: 「幸運衛星をつかまえて」（プレイ開始）、「タイトルへ」（遊び方・ポーズ・結果画面から）、結果画面の「もう一度」、ポーズ画面からの「再開」のたびに毎回
  - リワード広告（チート）: ゲームオーバー（悪い言葉に触れた・見逃しすぎた）のとき「広告を見て続ける」（1 ゲーム 3 回まで。悲しい演出を見届けられるよう 2.6 秒後に出し、6 秒で自動的に結果へ）。
    見終わると画面の衛星を片づけて、運気・残り時間はそのままで続きから。使ったことは結果画面とシェア文に「やり直し N 回」と出る
  - EU など同意が必要な地域ではタイトル画面に「広告の設定」
- タイトル画面にバージョン（ビルド番号）とプライバシーポリシーへのリンク

ビルドは GitHub Actions（`.github/workflows/android.yml`）で行います。

1. `npm ci` → `npm run build:app`（`www/` に Web ファイルをコピーし、Web 版だけの部分を取り除き、`ads-config.js` と `build-info.js` を生成）→ `npx cap sync android` → `./gradlew assembleDebug`
2. 既定ブランチなら、Release `android-latest` の `fortune.apk` を差し替え（動作確認用・テスト広告）
   - リリース画面: https://github.com/techgymjp/fortune/releases/tag/android-latest （QR コード: `docs/apk-qr.png`）
   - APK 直接: https://github.com/techgymjp/fortune/releases/latest/download/fortune.apk
3. GitHub Secrets に署名鍵（`ANDROID_KEYSTORE_BASE64` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD`）があれば、本番広告で署名付き AAB を作り Artifact に上げる

![Android 版（動作確認用 APK）のリリース画面の QR コード](docs/apk-qr.png)

## iOS アプリ

Android 版と同じ Capacitor の `ios/`（Swift Package Manager の構成）で、JET STRIKE（techgymjp/jet-fighter）の iOS 版と同じ構成です。
Mac での作業手順と審査へのメモは [`docs/IOS_BUILD.md`](docs/IOS_BUILD.md)、App Store の掲載情報と画像は `docs/store/ios/` にあります。

- Bundle ID: `jp.techgym.fortune`（Team `GNM3VTX9YG`）。iPhone 専用・縦画面固定・全画面・プレイ中は画面を消さない
- ホーム画面の名前とトラッキング確認の説明は 15 言語（`ios/App/App/<言語>.lproj/InfoPlist.strings`）
- Dynamic Island とホームバーを避けて表示（iOS アプリのときだけ `html.ios` を付けて `env(safe-area-inset-*)` を使う）
- 広告は Android と同じ（`ads.js` の `UNITS.ios`）。同意確認のあとにトラッキングの許可を確認する
- `npm run ios:sync`（テスト広告）／ `npm run ios:release`（App Store 用・本番広告）／ `npm run ios:open`
- GitHub Actions: `.github/workflows/ios.yml`（署名なしでビルドできるかの確認）、`.github/workflows/ios-release.yml`（Secrets があれば TestFlight へアップロード）

AdMob のアプリ ID は `android/app/src/main/res/values/strings.xml` の `admob_app_id`（今は Google のテスト用 ID）、本番の広告ユニット ID は `ads.js` の `UNITS.android.production`（今は空。空の種類は本番ビルドでは出さない）にあります。
動作確認用 APK はどれもテスト広告、Google Play 用の AAB は本番の広告です。

Web 版だけの部分（結果画面の X・LINE・Facebook へのリンク、カード画像の保存リンク、確認用の `#debug`）は `web-only` の目印で囲んであり、アプリ用のビルドでは取り除かれます。

手元で試すとき: `npm install` → `npm run android:sync` → `npm run android:open`（Android Studio が必要）。
アイコンと起動画面の元画像は `assets/` にあります（ゲームの地球と金の衛星から作成）。

## ライセンス

このゲームの著作権はテックジム株式会社に帰属します（All rights reserved）。許可なく複製・改変・再配布すること、Web サイトやアプリとして公開・販売することを禁止します。
テックジムの受講生が学習目的で複製・改変することは許可しますが、アプリストアでの公開・広告の掲載・販売などの商用利用は禁止します。
詳しくは [`LICENSE`](LICENSE) を見てください。地球の画像・星のデータなど第三者の素材は、それぞれのライセンス（上の「地球と宇宙」と `LICENSE`）に従います。
