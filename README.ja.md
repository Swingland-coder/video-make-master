<div align="center">

# video-make-master

**記事、PDF、講演、操作画面収録をナレーション付き動画に変換 —— あなたの AI エージェントが駆動します。**

[English](README.md) · [简体中文](README.zh-CN.md) · **日本語**

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Node ≥ 18.18](https://img.shields.io/badge/node-%E2%89%A518.18-brightgreen)](package.json)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Tests](https://img.shields.io/badge/tests-node%3Atest-informational)](tests/)

</div>

<!--
  ヒーローデモ —— リリース前に追加：
  <p align="center"><img src="docs/demo.gif" width="720" alt="video-make-master demo"></p>
  および GitHub Release アセットに 60–90 秒の動画。
  自分で生成した映像を使うこと。顧客が完成させた映像は決してコミットしないこと。
-->

video-make-master は **Agent Skill** です。コーディングエージェントが読む `SKILL.md` と、決定的な処理（テキスト読み上げ、タイムラインコンパイル、フレームレビュー、レンダリング）を担う小さな CLI（`vw`）で構成されます。作りたい動画を説明すれば、エージェントがビート単位で台本を書き、`vw` がそれを MP4 にします。

基本ルール：**編集するのは台本だけで、タイムスタンプは決して書きません。** `vw build` が実際のナレーション音声を計測し、すべてのアンカー、字幕、トランジションをそこから導出します。

---

## 作れるもの

| モード | 入力 | 出力 | 台本ファイル |
|---|---|---|---|
| **Explainer** 解説動画 | 記事、PDF、講演原稿（＋画像） | ナレーション付き解説動画、19 種類のショット | `script.json` |
| **Cut** カット編集 | 生素材（ローンチイベント、vlog、録画） | ハイライト集：クリップ＋エフェクト＋要点カード＋ビート同期のピアノ | `cut.json` |
| **Commentary** 解説コメント | 講演 / 基調講演 / インタビュー録画 | 3–5 分のナレーション付き解説コメント：論旨の連鎖＋逐語引用＋元映像に重ねるグラフィック | `talk.json` |
| **Demo** シーンデモ | アプリ / Web の操作画面収録 | プロダクト動画：動く実 UI、カメラワーク、5 つの物語骨格、デフォルト 9:16 | `demo.json` |

4 つのモードすべてが `aspect`（`16:9` / `9:16` / `1:1` / `4:5` / `3:4`）を受け付け、Remotion で 30 fps でレンダリングし、最後に正しい音楽クレジットを表示します。

---

## クイックスタート

```bash
git clone https://github.com/Swingland-coder/video-make-master.git
cd video-make-master
./install.sh                      # → ~/.agents/skills/video-make-master
# or target your agent explicitly:
./install.sh ~/.claude/skills/video-make-master
```

`install.sh` は Node の依存関係をインストールし、音楽とフォントをダウンロード（SHA256 検証済み）し、外部ツールを確認します。その後：

```bash
export OPENAI_API_KEY=sk-...      # any OpenAI-compatible endpoint, see docs/CONFIGURATION.md
node ~/.agents/skills/video-make-master/bin/vw.mjs doctor
```

`doctor` が green になったら、エージェントにこう伝えます：

> 「`./article.md`」を 90 秒の解説動画にして
>
> *“Turn `./article.md` into a 90-second explainer video.”*

エージェントが自分で 3 つのステージを実行します：

```bash
vw init article.md ./my-video      # extract text + images
vw annotate ./my-video             # vision model labels each image
#    … agent writes ./my-video/script.json …
vw check ./my-video                # hard validation — ✗ must be zero
vw build ./my-video                # TTS per beat → timeline.json from real audio durations
vw snap  ./my-video                # contact sheet of every beat
vw see   ./my-video                # vision model reviews the frames → review.json
vw render ./my-video               # ./my-video/out/final.mp4
```

ヒント：`alias vw="node ~/.agents/skills/video-make-master/bin/vw.mjs"`。

---

## 仕組み

```mermaid
flowchart TD
  A[Source: PDF / MD / footage / screen recording] --> B[vw init / footage / screens<br/>extract text, images, OCR, events]
  B --> C[Agent writes one script file<br/>script.json · cut.json · talk.json · demo.json]
  C --> D{vw check<br/>hard rules}
  D -- ✗ --> C
  D -- ✓ --> E[vw build / cut / talk / demo<br/>TTS → real durations → timeline.json]
  E --> F[vw snap → contact.jpg]
  F --> G[vw see → review.json<br/>vision model finds overlap, clipping, off-topic frames]
  G -- problems --> C
  G -- clean --> H[vw render → out/final.mp4]
```

なぜ破綻しないのか：

- **唯一の情報源。** エージェントは*何を、どの順で、どのショットで言うか*だけを書きます —— タイムコードは決して書きません。`vw build` がナレーションを計測し、アンカー、字幕ブロック、トランジションの重なりを計算します。
- **検証は「推奨」ではない。** `vw check` は未知のショット、誤った引数型、ナレーションに存在しない `anchor`/`marks`、元テキストに存在しない数値や `sourceRefs`、画面上のページ番号、同一ショットの 3 連続、2 つを超えるウィップ/フラッシュトランジションを拒否します。
- **モデルが自分のフレームをレビューする。** `vw snap` は各ビートの確定フレームをレンダリングし、`vw see` はフルレンダリングに時間をかける前に、視覚モデルに重なり・切れ・遮蔽・主題から外れたフレームを洗い出させます。
- **品味はコード化されており、即興ではない。** 画面テキストは 12 文字以内の要約であり、ナレーションの写しではありません。構造は積み上がり、ループは回転し、収束は流れる —— 絵が意味を運びます。

---

## 動作要件

| | 必要な場面 | 備考 |
|---|---|---|
| Node.js ≥ 18.18（20 LTS 推奨） | すべて | `fetch`、`AbortSignal.timeout` |
| ffmpeg + ffprobe | すべて | `libx264`、`libfreetype`（drawtext）が必要 |
| Python 3.9+（`numpy`、`Pillow`） | すべて | `pip3 install -r requirements.txt` |
| `pdfplumber`、`pypdfium2` | PDF に対する `vw init` | それ以外は任意 |
| TTS エンジン | ナレーション付きモード | デフォルトは macOS `say`；`tts.engine: command` で**任意の CLI TTS**（edge-tts、piper、OpenAI TTS…） |
| swiftc + macOS Vision | `vw footage`、`vw screens` | 焼き込み字幕の OCR；**解説動画（Explainer）モードでは不要** |
| Chrome Headless Shell | `vw render`、`vw snap` | 初回レンダリング時に Remotion が自動ダウンロード（約 140 MB、カレントディレクトリの `node_modules/.remotion/` に配置） |
| OpenAI 互換エンドポイント（視覚＋テキスト） | `annotate`、`see`、`footage` | `build`、`cut`、`talk`、`demo`、`snap`、`render` はモデル不要 |

**プラットフォーム対応**

| | 解説動画（Explainer） | カット編集（Cut）/ 解説コメント（Commentary）/ シーンデモ（Demo） |
|---|---|---|
| macOS | ✅ 完全対応 | ✅ 完全対応 |
| Linux | ✅ `tts.engine: command` で対応 | ⚠️ OCR 利用不可 —— 現時点で `footage`/`screens` は macOS Vision が必要（[ロードマップ](docs/ROADMAP.md) を参照） |
| Windows | ⚠️ 未検証（WSL を使用） | ⚠️ 未検証 |

---

## 設定

3 層で、後ろのものが優先されます：`config.json`（デフォルト）→ `config.local.json`（gitignore 対象）→ 環境変数。

```bash
export VW_BASE_URL=https://api.openai.com/v1   # or OpenRouter / DeepSeek / DashScope / Ollama …
export VW_API_KEY=sk-...
export VW_MODEL_VISION=gpt-4o-mini
export VW_MODEL_TEXT=gpt-4o-mini
export VW_VOICE=Tingting                       # macOS say voice
```

完全なリファレンス、プロバイダープリセット、差し替え可能な TTS のレシピ：**[docs/CONFIGURATION.md](docs/CONFIGURATION.md)**。

---

## プライバシー —— あなたのマシンから外部へ出るもの

| コマンド | 設定したモデルエンドポイントに送信されるもの |
|---|---|
| `vw annotate` | プロジェクト内のすべての画像（base64） |
| `vw footage` | 動画全体をカバーするフレームシート、OCR した字幕テキスト全文、ピークフレーム（顔が含まれる場合あり） |
| `vw see` | あなたのコンテンツをレンダリングした静止画 |

`vw screens`、`demo`、`cut`、`talk`、`build`、`snap`、`render` は何も送信しません。このリポジトリに**テレメトリはありません**。

- 機密性の高い素材なら？ `vw footage --no-llm` ですべてをローカルに保てます（OCR＋ショットリストのみ。クリップ範囲は `src:[a,b]` で手動指定します）。
- 呼び出しログ（`.vw/llm.jsonl`）はモデル名、入力のハッシュ、token 使用量を記録します —— 内容は決して記録しません。`VW_NO_AUDIT=1` で無効化できます。
- 設定するエンドポイントのデータ処理規約を必ず確認してください。video-make-master はその判断を代行することはできません。

詳細：[SECURITY.md](SECURITY.md)。

---

## リポジトリ構成

```
SKILL.md              what the agent reads (modes, constraints, workflow)
bin/vw.mjs            CLI: doctor init annotate catalog check build snap see render footage cut transcript talk screens demo
lib/                  compilers, validators, media + render helpers, OCR (Python/Swift)
remotion/             React compositions for the four modes (19 shot components)
references/           the specs the agent reads before writing each script file
assets/music/         library.json (beats, downbeats, energy) — MP3s are fetched, not committed
docs/                 configuration, architecture, roadmap
tests/                node:test suite (validators, JSON parsing, TTS engines, asset manifest)
scripts/              fetch-assets (SHA256), lint (syntax + private-info scan), test runner
```

---

## FAQ

**LLM なしで動きますか？** `build` / `cut` / `talk` / `demo` / `snap` / `render` は動きます —— 台本ファイルは自分で書きます。モデルに依存するのは `annotate`、`see`、そして `footage` のモーメント検出です。

**ローカルモデルは使えますか？** はい、OpenAI 互換エンドポイントなら何でも動きます（Ollama、vLLM、LM Studio…）。`annotate`/`see` の品質は視覚能力に左右されます。

**Remotion はオープンソースですか？** いいえ。Remotion は個人と 3 人以下の企業には無料です。それより大きい企業には Company License が必要で、自動化されたバッチレンダリングは *Remotion for Automators*（レンダリングごとの課金）の対象になります。商用利用の前に <https://www.remotion.dev/pricing> を確認してください。video-make-master 自体は Apache-2.0 です。

**なぜリポジトリに音楽ファイルがないのですか？** 45 MB の CC BY トラックに 17 MB のフォントを加えると、「skill」リポジトリのクローンが重くなります。`scripts/fetch-assets.mjs` が元の配布元からダウンロードして SHA256 を検証します —— `library.json` のビート同期データはその正確なファイルにのみ一致します。

**音楽は CC BY です —— クレジット表示は必要ですか？** はい。ただしコンパイラが代行します：音楽を使ったすべての映像の最後に、タイトル / 作者 / ライセンス URL が入ります。

**90 秒の解説動画にはどれくらいかかりますか？** おおよそ 11–13 ビート：TTS とタイムラインコンパイルで数分、その後 Remotion のレンダリングが 1 回（マシンスペックと `render.concurrency` により数分）。

---

## ロードマップ

[docs/ROADMAP.md](docs/ROADMAP.md) を参照。要点：クロスプラットフォーム OCR、ショット種類の追加、ホスト型レンダリングのレシピ、テンプレートギャラリー。

## コントリビュート

Issue や PR を歓迎します —— [CONTRIBUTING.md](CONTRIBUTING.md) を参照。初心者向けの issue にはラベルが付いています；最も取り組みやすいのはバリデータスイートです。

## ライセンスとクレジット

video-make-master は **Apache-2.0** です（[LICENSE](LICENSE)）。商用利用が可能です。音楽・フォント・ランタイム依存関係（Remotion のライセンス条項を含む）は [NOTICE.md](NOTICE.md) に記載されています。

video-make-master で午後 1 つぶんの時間が浮いたなら、⭐ を付けると他の人も見つけやすくなります。
