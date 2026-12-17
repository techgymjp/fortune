# App Store 掲載情報（下書き）

15 言語（＋メキシコ向けスペイン語）の文章とスクリーンショットは、GitHub Actions の「App Store listing」で App Store Connect に登録できます（文章は `listings.json`。下の日本語・英語と同じ内容）。手で入れるときは、App Store Connect の各ページに貼り付けて使います。プライマリ言語は日本語。英語は「ローカリゼーション」で「英語（米国）」を追加して入れます。
Google Play 用は `../listing.md` と `../listings/`（15 言語）です。App Store でほかの言語を追加するときは、`../listings/<言語>.txt` の「詳しい説明」を概要に使えます。

## 画像（このフォルダ）

| 欄 | ファイル | サイズ |
| --- | --- | --- |
| 「Dynamic Island 搭載 iPhone（中型ディスプレイ）」のスクリーンショット（日本語） | `6.3inch/ja-1-title.png` 〜 `ja-4-card.png` | 1206 × 2622（縦向き） |
| 同（英語） | `6.3inch/en-1-title.png` 〜 `en-4-card.png`（英語の画面で撮影） | 1206 × 2622（縦向き） |
| 同（ほかの 13 言語） | `6.3inch/<言語>-1-title.png` 〜 `<言語>-4-card.png`（es pt de fr it ko zh-TW id ru vi tr th ar。その言語の画面で撮影） | 1206 × 2622（縦向き） |
| 「ヘッダと検索結果」のヘッダ | `appstore-header-3840x1646.png` | 3840 × 1646 |
| 「ヘッダと検索結果」の検索結果 | `appstore-search-3840x2560.png`（ヘッダを入れたらこれも入れる） | 3840 × 2560 |

- このゲームは縦画面なので、スクリーンショットは 6.3 インチの縦向き（1206 × 2622。JET STRIKE の 2622 × 1206 を縦にしたもの）。同じ欄に入れられる
- 4 枚の中身：1 タイトル画面／2 プレイ中（言葉の衛星）／3 キャッチの瞬間／4 結果画面のラッキーカード。アプリには入らない Web 版だけのもの（Google Play へのリンク・SNS のボタン・カードの保存ボタン）は消して撮っている
- ヘッダと検索結果は、プレイ中の地球・月・言葉の衛星の場面（運勢や得点の表示は入れていない。App Store がアプリ名を重ねる）
- アイコンはアプリのビルドに入っているので、App Store Connect には入れなくてよい

---

## 日本語

**名前**（30 文字以内。App Store 全体で重複不可）

```
運気を上げる 幸運衛星キャッチ
```

**サブタイトル**（30 文字以内。名前の下に出る）

```
ポジティブな言葉で開運する宇宙ゲーム
```

**プロモーション用テキスト**（170 文字以内。審査なしでいつでも書き換えられる）

```
高度400kmから見下ろす本物の地球。そのまわりをめぐる「言葉の衛星」から、ポジティブな言葉だけをタップしてつかまえよう。1日3分やり抜いた日は、30種類のラッキーカードから1枚もらえます。
```

**概要**（4000 文字以内。Google Play の詳しい説明と同じ）

```
高度400km、宇宙から見下ろす本物の地球。
その周りをめぐってくる「言葉の衛星」をつかまえて、あなたの運気を上げる開運ことばゲームです。
良い言葉は素通りさせずにキャッチ。悪い言葉は素通りさせて、忘れてしまおう。

■ あそびかた
・「ありがとう」「最高」「ワクワク」…ポジティブな言葉の衛星をタップしてキャッチ
・ネガティブな言葉の衛星には触れないこと。一度でも触れるとゲームオーバー。素通りさせて忘れれば、少し運気が上がる
・ポジティブな言葉を見逃すと運気が下がる。見逃しすぎるとゲームオーバー
・遠くの小さな衛星ほど高得点（最大×3）。連続キャッチでコンボ倍率アップ
・ときどき現れる金色の衛星は大チャンス

■ 今日の運勢は「大凶」から「超大吉」まで
・「末吉」からスタート。言葉をつかまえるたびに運勢ランクが上がっていく
・3分間やり抜くと「徳」が上がり、ことばレベルもアップ。言葉はだんだん難しく、四字熟語も登場

■ 1日1枚、ラッキーカード
・3分間やり抜いた日は、30種類のラッキーカードを1枚もらえる
・集めたカードはコレクションでいつでも見返せて、画像のままシェアもできる

■ 本物の人工衛星の軌道でやってくる
・低軌道、極軌道、静止軌道、モルニヤ軌道、らせん状の軌道上昇、ランデブー、衛星の列（コンステレーション）など9種類の動き
・時間がたつほど、徳が高いほど、いろいろな軌道が現れる

■ 本物の宇宙と星空
・地球は NASA の衛星画像から作った本物の姿。昼は大陸と雲と海、夜は街の明かりと緑色の大気光
・太陽と月は、遊んでいる今この時刻の本当の位置に。月は満ち欠けもする
・約5000個の実在の恒星、天の川、88星座の線。時刻と場所に合わせて本当の向きに見える
・左右のスワイプで軌道の向きを変え、上下のスワイプで空を見上げられる

■ こんな人におすすめ
・ポジティブな言葉で前向きな気分になりたい
・すき間時間に1日3分だけ遊べるゲームを探している
・宇宙、地球、星空、人工衛星が好き
・運気アップ、開運、今日の運勢が気になる

■ そのほか
・神秘的な宇宙のBGMと、キャッチしたときのきらめく効果音
・結果は「今日の運勢」としてシェアできる
・ゲームオーバーのとき、広告を見て続きから遊べる（1ゲーム3回まで）
・通信なしでも遊べる（広告・シェアは通信が必要）
・日本語を含む15言語に対応

1日3分、良い言葉を集める習慣を。
※ 運勢やカードはゲームの中の楽しみです。
```

**キーワード**（100 文字以内。カンマ区切り・スペースなし。名前に入っている語は入れなくてよい）

```
開運,運勢,ポジティブ,言葉,ことば,宇宙,地球,人工衛星,星空,星座,タップ,脳トレ,癒し,ラッキー,カード,コレクション
```

---

## English (U.S.)

**Name** (max 30 characters)

```
Raise Your Luck - Space Catch
```

**Subtitle** (max 30 characters)

```
Tap positive words in space
```

**Promotional text** (max 170 characters)

```
See the real Earth from 400 km up. Catch only the satellites carrying positive words and raise your luck. Finish 3 minutes a day to collect one of 30 Lucky Cards.
```

**Description** (max 4000 characters. Same as Google Play)

```
You are 400 km above the real Earth.
Satellites carrying words are circling the planet. Catch the positive ones and raise your luck in this relaxing 3-minute word game.
Never let a good word slip past you. Let the negative ones pass by and forget them.

■ How to play
- Tap satellites with positive words like "Thank you", "Awesome" and "Smile" to catch them
- Never touch a satellite with a negative word. One touch and the game is over. Let it pass and your luck goes up a little
- Missing a positive word lowers your luck. Miss too many and the game is over
- Catch them while they are far away and small for more points (up to ×3). Keep catching for a combo bonus
- Golden satellites are a big chance

■ Today's fortune, from "Very Bad Luck" to "Supreme Luck"
- You start at "Luck Ahead". Every word you catch raises your fortune
- Finish the 3 minutes to gain Virtue and raise your word level. Words get harder and satellites get faster

■ One Lucky Card a day
- On days you finish the 3 minutes, you get one of 30 Lucky Cards
- See your cards any time in the Collection, and share them as images

■ Real satellite orbits
- Nine movements based on real satellites: low Earth orbit, polar orbit, geostationary orbit, Molniya orbit, spiral orbit raising, rendezvous, satellite trains and more
- More kinds of orbits appear as time goes on and as your Virtue grows

■ The real Earth and night sky
- The Earth is made from NASA satellite images: continents, clouds and oceans by day, city lights and green airglow by night
- The Sun and the Moon are where they really are right now, and the Moon has its real phase
- About 5,000 real stars, the Milky Way and the 88 constellations, in their true directions
- Swipe left or right to turn your orbit, and up or down to look up at the stars

■ Great for you if you
- want a positive mood boost with good words
- want a short casual game to play for 3 minutes a day
- love space, the Earth, stars, astronomy and satellites
- like daily fortunes and lucky charms

■ And more
- Mysterious space music and sparkling sounds
- Share your result as "Today's fortune"
- After a game over, watch an ad to keep playing (up to 3 times per game)
- Play offline (ads and sharing need a connection)
- 15 languages

Collect good words for 3 minutes a day.
* Fortunes and cards are just for fun in the game.
```

**Keywords** (max 100 characters, comma-separated, no spaces)

```
fortune,luck,lucky,positive,words,affirmation,space,earth,satellite,stars,constellation,tap,relax
```

---

## そのほかの欄

| 欄 | 入力内容 |
| --- | --- |
| サポート URL | https://techgym.jp/ |
| マーケティング URL（任意） | https://techgym.jp/column/claude-code-game-fortune/ |
| プライバシーポリシー URL（App 情報） | https://techgym.jp/privacy-policy/ |
| 著作権 | 2026 TECH GYM K.K. |
| カテゴリ | ゲーム（サブカテゴリ：ワード、カジュアル） |
| 価格 | 無料 |
| コンテンツの配信権 | 第三者のコンテンツを含む：「はい」→ 権利を持っている（使ってよい）と答える。NASA の地球画像と d3-celestial の星のデータで、アプリの「遊び方」の最後に出典を表示している |
