# iOS 版をビルドして App Store に出す手順（Mac での作業）

「運気を上げる」の iOS 版は、Android 版と同じ Capacitor で作っています（`ios/` フォルダ）。構成は JET STRIKE（techgymjp/jet-fighter）の iOS 版と同じです。
コードの準備はできているので、Mac では「ビルドして App Store Connect にアップロードする」作業だけを行います。

- Bundle ID：`jp.techgym.fortune`（Android のパッケージ名と同じ）
- チーム：Team ID `GNM3VTX9YG`（Xcode の設定に入れてあります）。Apple Developer には個人で登録しています（App Store の販売元は個人名になります）
- 対応端末：iPhone（**縦画面固定**）。iPad では iPhone 用の画面で動きます
- 言語：15 言語（端末の言語に合わせて表示。ホーム画面の名前は日本語の端末で「運気を上げる」、それ以外で「Raise Luck」）
- 広告：AdMob（iOS 用のアプリと広告ユニット。バナー・インタースティシャル・リワード）。起動時に「トラッキングの許可」の確認画面が出ます

---

## 0. 最初にブラウザでやること（このゲームで 1 回だけ）

1. **Apple Developer**（developer.apple.com）→「Certificates, Identifiers & Profiles」→「Identifiers」→「＋」→「App IDs」→「App」
   - Description：`Raise Your Luck`（英数字で）
   - Bundle ID：「Explicit」で `jp.techgym.fortune`
   - Capabilities：何もチェックしない
2. **App Store Connect**（appstoreconnect.apple.com）→「アプリ」→「＋」→「新規 App」
   - プラットフォーム：iOS ／ 名前：`運気を上げる 幸運衛星キャッチ` ／ プライマリ言語：日本語
   - バンドル ID：1 で登録したもの ／ SKU：`fortune`（あとから変更不可）／ ユーザアクセス：アクセス制限なし
3. **AdMob**
   - 「アプリを追加」→ **iOS** →「ストアに掲載されていない」で登録し、**バナー・インタースティシャル・リワード**の広告ユニットを作る
   - アプリ ID と広告ユニット ID 3 つを Claude Code に渡す（`ios/App/App/Info.plist` の `GADApplicationIdentifier` と `ads.js` の `UNITS.ios.production` に入れる。**設定済み**。広告ユニットを消して作り直したら、新しい ID を渡し直す）
   - 「プライバシーとメッセージ」→「欧州の規制」のメッセージに iOS アプリも追加する

---

## 1. Mac の準備（最初の1回だけ）

1. **Xcode** を App Store からインストールする（数十 GB あるので時間がかかります）。インストール後に一度起動し、追加コンポーネントのインストールを済ませる
2. Xcode の「Settings…」→「Accounts」→「＋」で、Apple Developer に登録している Apple ID でサインインする
3. **Node.js**（LTS 版）を https://nodejs.org/ からインストールする
4. ターミナルでリポジトリを取得する
   ```bash
   cd ~/Desktop   # 置きたい場所（どこでもよい）
   git clone https://github.com/techgymjp/fortune.git
   cd fortune
   npm ci
   ```
   `git` がないと言われたら、表示に従って「コマンドライン・デベロッパツール」をインストールしてから、もう一度実行します。

2回目以降は、`cd fortune` のあと `git pull` と `npm ci` で最新にします。

---

## 2. 自分の iPhone で動作確認する（テスト広告）

```bash
npm run ios:sync    # ゲームのファイルを iOS のプロジェクトにコピー（テスト広告）
npm run ios:open    # Xcode で開く
```

1. iPhone を USB ケーブルで Mac につなぎ、iPhone で「このコンピュータを信頼」を許可する
2. iPhone の「設定」→「プライバシーとセキュリティ」→「デベロッパモード」をオンにする（再起動を求められます。項目がない場合は、Xcode で一度 iPhone を選ぶと表示されます）
3. Xcode の上部で、実行先に自分の iPhone を選ぶ
4. 左の「App」→「Signing & Capabilities」で、「Automatically manage signing」がオン、Team に自分のチームが選ばれていることを確認する
5. ▶（Run）を押すと、iPhone にアプリが入って起動する

確認すること：

- 縦画面で全画面表示になる。言語の選択と音のボタンが Dynamic Island に重ならない。下の広告とボタンがホームバーに重ならない
- トラッキングの確認画面が出る
- 音が鳴る。衛星をタップできる。左右・上下のスワイプで向きが変わる
- 開始・もう一度・タイトルへ・ポーズからの再開で**テスト広告**（全画面）、タイトルと結果画面の下にバナー、ゲームオーバーで「広告を見て続ける」が出る
- 結果とカードのシェアで iOS の共有メニューが出る
- 機内モードでも遊べる（広告とシェア以外）

---

## 3. App Store 用にビルドしてアップロードする（本番広告）

```bash
git pull && npm ci
npm run ios:release   # 本番の広告 ID でコピーする（ここが ios:sync と違う）
npm run ios:open
```

1. Xcode の左で「App」→「General」→「Identity」を開き、**Build の番号を前回より大きくする**（初回は 1。アップロードのたびに 2、3…と上げる。同じ番号は二度アップロードできない）。Version は 1.0.0
2. 上部の実行先を「**Any iOS Device (arm64)**」にする
3. メニューの「Product」→「**Archive**」
4. 終わると Organizer が開くので、「**Distribute App**」→「**App Store Connect**」→「Upload」で進める（途中の確認は既定のまま「Next」でよい）
5. 10〜30 分ほどで、App Store Connect の「TestFlight」タブにビルドが表示される

輸出コンプライアンス（暗号化）の質問は、Info.plist で「独自の暗号化は使っていない」と設定済みなので、聞かれません。

**注意**：`ios:release` でビルドしたアプリは本番の広告が出ます。TestFlight で確認するときも、**本番の広告はタップしない**でください（AdMob のアカウント停止の対象）。Xcode から iPhone に直接入れて試すときは、`npm run ios:sync` でテスト広告に戻してから実行します。

---

## 4. TestFlight で確認する

1. App Store Connect の「TestFlight」→「内部テスト」でグループを作り、自分を追加する
2. iPhone に「TestFlight」アプリを App Store から入れ、届いた招待から「運気を上げる」をインストールする

---

## 5. App Store Connect で審査に出す

掲載する文章と画像は `docs/store/ios/listing.md` にまとめてあります。15 言語の文章（`docs/store/ios/listings.json`）とスクリーンショットは、GitHub の「Actions」→「App Store listing」→「Run workflow」で登録できます（審査には出さない。実行中は App Store Connect で同じ欄を編集しない）。ヘッダと検索結果の画像は手で入れます。「配信」タブ（iOS App のバージョン 1.0.0）で入力します。

| 項目 | 入力内容 |
| --- | --- |
| スクリーンショット | 「Dynamic Island 搭載 iPhone（中型ディスプレイ）」の欄に、`docs/store/ios/6.3inch/` の画像を入れる。日本語版（ja-）と英語版（en-）各 4 枚。**縦画面のゲームなので 1206 × 2622（縦向き）** |
| ヘッダ・検索結果 | 「ヘッダと検索結果」タブに `docs/store/ios/appstore-header-3840x1646.png` と `appstore-search-3840x2560.png` |
| 名前・サブタイトル・プロモーション用テキスト・概要・キーワード | `docs/store/ios/listing.md`（日本語と英語） |
| サポート URL | https://techgym.jp/ |
| プライバシーポリシー URL（App 情報） | https://techgym.jp/privacy-policy/ |
| 著作権 | 2026 TECH GYM K.K. |
| カテゴリ | ゲーム（ワード、カジュアル） |
| コンテンツの配信権 | 第三者のコンテンツを含む（NASA の地球画像、d3-celestial の星のデータ。使ってよいもので、「遊び方」の最後に出典を表示） |
| ビルド | TestFlight で確認したビルドを選ぶ（App Store Connect のバージョンも 1.0.0 にしておく。1.0 のままだとビルドが選べない） |
| 年齢制限 | 質問に答える（暴力・ギャンブルなどはなし。「運勢」はゲームの演出で、占いのサービスではない） |
| App のプライバシー | AdMob が収集するデータを申告する（下記） |
| App Review に関する情報 | ログイン不要。連絡先を入力。メモに下の「審査へのメモ」を貼る |

**App のプライバシー（AdMob を使うアプリの目安）**
Google の「Apple の App Store のデータ開示要件への準備」（AdMob のヘルプ）に、AdMob が収集するデータの一覧があります。必ずそちらを見て最終確認してください。目安は次のとおりです。

- 収集する：ID（デバイス ID）、使用状況データ（広告データ、製品の操作）、診断（クラッシュデータ、パフォーマンスデータ、その他の診断データ）、位置情報（おおよその場所）
- 目的：サードパーティ広告、アナリティクス
- ユーザーに関連付け：しない
- トラッキングに使用：デバイス ID と広告データは「する」
- ゲーム自体が集めるものはない（成績やカードは端末の中だけに保存）

**審査へのメモ**（`docs/store/ios/review-notes.txt`。「App Store listing」の Actions で文章と一緒に登録される。手で入れるときは App Review に関する情報の「メモ」に貼る。約 3,950 文字で、上限の 4,000 文字に収まっています。初回に「Guideline 2.1 - Information Needed」が来たら、同じ文を返信する）

```
1. Purpose and audience: Raise Your Luck (運気を上げる) is a free casual word game for ages 13+. Seen from 400 km above the real Earth, the player taps "word satellites" with positive words and lets negative ones pass. A game lasts 3 minutes.

2. How to use: No login or account. Tap the red start button on the title screen. "How to play" explains the rules. 15 languages (follows the device language; switchable on the title screen).

3. External services: Google AdMob (banner, interstitial and rewarded ads) with Google's consent form (UMP) and App Tracking Transparency, and the iOS share sheet. Rewarded ads are optional (continue a game that ended early). No other services or in-app purchases.

4. Regional differences: None, except that the ad consent form appears only where required (e.g. EEA/UK).

5. Regulated content / third-party material: Not a regulated industry. Fortune ranks and Lucky Cards are playful game elements, not real fortune-telling; no religious content. Third-party material: NASA Visible Earth imagery (Blue Marble, Black Marble) and star, constellation and Milky Way data from d3-celestial (BSD-3-Clause, Hipparcos catalogue). Both are credited on the "How to play" page. All other graphics, sounds, words and the 30 Lucky Card illustrations were made for this app.

6. Originality (Guideline 4.3): Raise Your Luck is not spam, a re-skin or a repackaged template.
- We designed and programmed it ourselves for this app. It does not copy any other app and was not made from a template, an app generator or purchased code.
- It is not a variation of our other apps: each of our games has its own game system built for that title, and we do not reuse a game template, even within a genre.
- Only this game has: a real-time view of the Earth from orbit with the actual positions of the sun and moon, 5,044 real stars and the 88 constellations; word satellites that move on 9 real orbit types (polar, geostationary, Molniya, rendezvous, satellite trains and more); word lists in 15 languages that get harder with the player's "virtue" level; fortune ranks from "Very Bad Luck" to "Supreme Luck"; and one Lucky Card a day from a collection of 30.
- Shared parts are only standard infrastructure (Capacitor app shell, Google Mobile Ads SDK, build scripts). Binaries may look similar technically, but the games are different.
- One app, one Bundle ID: no other versions (free/paid, regional or re-skinned) and no other accounts.
- If one of our apps seems too similar, please tell us which one. We can provide gameplay videos or source code.

7. App functionality (Guideline 4.2): Not a website wrapper. All content (code, Earth and star data, word lists, card illustrations; sounds are synthesized in real time) is bundled and playable offline (only ads and sharing need a connection). Uses native iOS features (share sheet, App Tracking Transparency).

8. Conditional features (Guideline 5.6): No hidden, dormant or remotely enabled features; the app behaves the same during review and downloads no code. Parts that appear only in some situations:
- "Watch an ad to continue" panel: when a game ends early (a negative word tapped or too many positive words missed), up to 3 times per game. It closes after 6 seconds; if no ad loads, a message says so and the results appear.
- Interstitial ad: when starting or retrying a game, returning to the title, or resuming from pause, only if an ad has loaded.
- Banner ad: bottom of the title, collection, pause and results screens only, never during play.
- Lucky Card: on the results screen, once a day, after finishing the full 3 minutes.
- "Ad settings" link: only where Google's consent form is required (e.g. EEA/UK).
- The start button briefly shows "Loading sound..." while audio is prepared. Switching apps pauses the game.
The app contains no debug menu, no test switches and no links to other app stores (the web version's store link and test tools are removed from the app build).
```

入力が終わったら「審査用に追加」→「審査へ提出」。

### ガイドライン 4.3 と 5.6 について（このゲームで対策していること）

- **5.6（審査で見えない機能）**：Web 版だけの部分は、アプリ用のビルド（`npm run build:app`。`ios:sync` と `ios:release` はこれを使う）で**ファイルから取り除いています**。非表示にしただけでは却下されます。取り除くもの：Google Play へのリンク、X・LINE・Facebook のボタン、カードの保存ボタン、確認用の `window.__unki`（`#debug`）。目印は HTML の `<!-- web-only -->` と JS の `// web-only:start` 〜 `// web-only:end` で、取り除き忘れがあればビルドが止まります（`scripts/build-web.js`）
- 条件によって出る画面・ボタン（広告を見て続ける、各広告、ラッキーカード、EU だけの「広告の設定」、言語の切り替え）は、上のメモの 8 にすべて書いてあります。ゲームに条件で出るものを足したら、メモにも足す
- **4.3（同じ作りのアプリの量産）**：メモの 6 で、このゲームだけの仕組みを挙げて、テンプレートの使い回しではないこと、共通なのは Capacitor と AdMob などの技術的な土台だけであることを書いています。「ほかのアプリとはジャンルが違う」とは書いていません
- 同じアプリを Bundle ID を変えて何本も出さない（Android と同じ 1 つの Bundle ID だけ）
- ストアの文章とスクリーンショットに「Android」「Google Play」などほかのプラットフォームの名前を入れない（`docs/store/ios/listing.md` は確認済み）
- 4.3 で却下されたら、同じ内容のまま何度も再提出しない。JET STRIKE では App Review への返信のあと、App Review Board に異議申し立てをした（techgymjp/jet-fighter の `docs/ANDROID_PORTING.md` 7-5 を参照）

---

## 6. 公開後にやること

- AdMob で iOS アプリを App Store のアプリに紐づける（「アプリ」→ iOS の「運気を上げる」→「アプリの設定」）
- App Store からインストールして、起動・同意画面・トラッキングの確認・広告を確認する

---

## 7. 自動化の準備（2回目以降を GitHub Actions に任せる場合）

push するだけで GitHub Actions（GitHub の Mac 環境）がビルドし、App Store Connect（TestFlight）にアップロードできるようにします。
API キーと証明書は Apple Developer のチーム共通なので、**JET STRIKE や首都高グランプリで作ったものをそのまま使えます**（新しく作る手順は techgymjp/jet-fighter の `docs/IOS_BUILD.md` の 7 章）。

このリポジトリの Secrets（https://github.com/techgymjp/fortune/settings/secrets/actions →「New repository secret」）に、次の 5 つを登録します。techgymjp は組織ではなく個人のアカウントなので、リポジトリごとに登録が必要です。

| 名前 | 内容 |
| --- | --- |
| `IOS_DIST_CERT_P12_BASE64` | 配布用の証明書（.p12）を変換した文字列 |
| `IOS_DIST_CERT_PASSWORD` | .p12 を書き出したときのパスワード |
| `ASC_KEY_ID` | API キーのキー ID |
| `ASC_ISSUER_ID` | Issuer ID |
| `ASC_KEY_P8_BASE64` | API キー（.p8）を変換した文字列 |

ファイルを文字列に変換してクリップボードにコピーするには、Mac のターミナルで次を 1 つずつ実行して、そのつど GitHub に貼り付けます。

```bash
base64 -i 証明書.p12 | tr -d '\n' | pbcopy
```

```bash
base64 -i AuthKey_XXXXXXXXXX.p8 | tr -d '\n' | pbcopy
```

登録したら：

- このリポジトリの既定のブランチ（`claude/charming-brahmagupta-rnlhby`）に push するたびに、`.github/workflows/ios-release.yml` が本番広告の設定でビルドして TestFlight にアップロードします。Secrets がなければ何もしません
- 手で動かすとき：GitHub の「Actions」→「iOS release (TestFlight)」→「Run workflow」
- ビルド番号は **100 + 実行回数**（Mac から手でアップロードした 1、2 と重ならない）。Version は `package.json` の version（1.0.0）
- 10〜30 分で TestFlight に出たら、バージョンのページの「ビルド」で新しい番号を選んで審査に出す。審査への提出は App Store Connect で行う
- 署名なしで「ビルドできるか」だけを確かめる `.github/workflows/ios.yml` は、Secrets がなくても push のたびに動きます

**注意**：証明書（.p12）、そのパスワード、API キー（.p8）は、チャット・AI へのアップロード・リポジトリへのコミットで**絶対に共有しない**でください。Claude Code には「登録した」とだけ伝えれば十分です。

---

## つまずきやすいところ

| 症状 | 対処 |
| --- | --- |
| アップロードで「同じビルド番号がすでにある」 | General の Build の番号を上げてから Archive し直す |
| Signing でエラー（チームが選べない、証明書がない） | Xcode の Accounts で Apple ID にサインインし直し、Team を選ぶ。「Automatically manage signing」をオンにする |
| 実行先に iPhone が出ない | ケーブルをつなぎ直し、iPhone で「信頼」を許可。デベロッパモードをオンにする |
| 実行先に「iOS 26.x Not Installed」と出る | 「Get」で iOS のシミュレーターと部品をダウンロードする（Archive にも必要） |
| ビルドが古いゲームのまま | `npm run ios:sync`（または `ios:release`）を実行し忘れている。`git pull` してから実行し直す |
| アップロードしたビルドが選べない | App Store Connect のバージョンが「1.0」のまま。1.0.0 に直して保存する |
| 「審査用に追加できません」（コンテンツの配信権・プライバシーポリシー URL） | 「アプリ情報」のコンテンツの配信権に答える。「アプリのプライバシー」でプライバシーポリシーの URL を入れる |
| スクリーンショットが受け付けられない | 欄が「中型ディスプレイ」（6.3 インチ）か確認する。このゲームの画像は 1206 × 2622 の縦向き |
| App Store の審査で「Xcode が古い」と言われる | Xcode を最新版に更新してから Archive し直す |
| 本番広告とテスト広告の取り違え | App Store 用は必ず `npm run ios:release`。Xcode から実機で試すときは `npm run ios:sync` に戻す |
