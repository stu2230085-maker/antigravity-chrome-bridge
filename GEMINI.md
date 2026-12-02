# GEMINI.md — Antigravity / Gemini 実行ポリシー & クラウドエージェント連携ルール

本ドキュメントは、本リポジトリ (`stu2230085-maker/antigravity-chrome-bridge`) における **Antigravity** および **Gemini（Web 版 + GitHub Remote MCP）** の実行方針、コードベース主要エントリポイント、並列サブエージェント運用、外部 AI エージェント（**Claude Opus**・**Copilot SWE Agent**・**Claude Code Agent**・**OpenAI Codex Agent**・**Google Jules**）との連携ルールを定義します。

### 関連ガバナンスドキュメントの役割分担

| ドキュメント | 主な内容 |
| :-- | :-- |
| [AGENTS.md](AGENTS.md) | モノレポ依存グラフ・ブランチ規約・モジュール拡張境界・GitHub Discussions 運用 |
| [CLAUDE.md](CLAUDE.md) | 絶対遵守の **6つのコア不変条件**・Opus アーキテクチャ/セキュリティ監査チェックリスト（全7項目） |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 開発環境セットアップ・5段階検証ゲート・Conventional Commits 規約 |
| `GEMINI.md`（本書） | Antigravity ローカル並列運用・Gemini Web MCP 運用・実コードマップ・外部エージェント連携 |

---

## 1. 実行方針（Antigravity ローカル & Gemini Web MCP の使い分け）

### 1.1 Antigravity ローカル優先 & 並列サブエージェント運用

- **GitHub Premium Requests 枠の温存**:
  - 通常の機能実装・バグ修正・リファクタリング・テスト実行・Git ブランチ作成／PR 作成は、GitHub 側のクラウドエージェント実行枠（Premium Requests）を消費しない **Antigravity 自身** で直接実行すること。
- **`invoke_subagent` による安全な並列実行プロトコル**:
  - 独立した複数ワークスペースに跨る中〜大規模タスクでは、**ファイル境界（Strict File Boundary）** を明示して並列実行する。
  - **先行変更ルール（共有契約の排他）**: `packages/protocol/src/commands.ts` のスキーマ変更や、ルート `package.json` / `pnpm-lock.yaml` の変更は **親エージェントが先に完了** させてからサブエージェントを起動し、マージ競合を防ぐこと。
  - **推奨レーン分割例**:
    - レーン A: `apps/server/**`
    - レーン B: `apps/extension/**`
    - レーン C: `packages/sdk/**`, `packages/cli/**`, `packages/mcp/**`
    - レーン D: `apps/dashboard/**` または `docs/**`・`.github/**`
  - 全サブエージェント完了後、必ず **親エージェントが一括で** `pnpm lint && pnpm build && pnpm typecheck && pnpm test && pnpm package:extension` を実行して整合性を検証すること。
- **GitHub Cloud Coding Agents への委譲条件**:
  - ユーザーから明示的に「GitHub のクラウドエージェントに投げて」「Copilot / Claude / Codex / Jules に Issue をアサインして」と指示された場合に限り、GitHub Issue 作成＋Bot アサインによってクラウドエージェントを起動すること。

### 1.2 Gemini Web 版（GitHub Remote MCP 経由）の運用ルール

Gemini Web 版から GitHub 公式リモート MCP サーバー（`https://api.githubcopilot.com/mcp/`）経由でリポジトリを操作する場合は、以下の制約と手順を必ず守ること。

- **`master` への直接コミット禁止**: ブランチ保護が未設定であっても `master` へ直接 `create_or_update_file` / `push_files` を行わず、必ず `create_branch` → 変更コミット → `create_pull_request` で PR を経由すること。
- **MCP ファイル閲覧・更新手順の厳守**:
  - クライアント環境によっては `get_file_contents` がファイル本文を返さずメタデータ（SHA）のみ返す場合がある。その場合は推測で書かず、`pull_request_read` (`get_diff` / `get_files`)・`get_commit` (`detail: "full_patch"`)・`search_code` 等で根拠を確認した範囲のみを編集し、未確認箇所は明示すること。
  - 既存ファイルを更新する際は、必ず対象ブランチの `ref` を指定して `get_file_contents` から最新の blob SHA を取得してから `create_or_update_file` を呼ぶこと。
- **検証ゲートの代替運用と CI 確認**:
  - Web セッションからはローカルの `pnpm` コマンドを実行できないため、PR 説明文に **「ローカル検証ゲート未実行（CI 待ち）」** と明記すること。
  - PR 作成後は `pull_request_read` (`method: "get_check_runs"`) で GitHub Actions CI（`.github/workflows/ci.yml`、Node 20 / 22）の結果を確認し、Biome フォーマットやテストで失敗した場合は修正コミットを追加すること。
- **Discussions 同期のフォールバック**: Web セッションからは `scripts/agent-discussions.mjs`（GraphQL）を直接実行できないため、Discussion への返信・ADR 提出は `.github/discussions/NN-*.md` を PR に含め、マージ後に `.github/workflows/agent-discussions.yml`（またはローカル環境）経由で同期すること。

---

## 2. コードベース主要エントリポイント（編集時の実コードマップ）

最新実装（v2.1 堅牢化・PR #37 反映済み）に基づく、変更・監査対象となる主要ファイルと実装上の注意点です。

| 領域 | 主要ファイル | 実装上の重要ポイント |
| :-- | :-- | :-- |
| **プロトコル / 共通定数** | `packages/protocol/src/commands.ts`<br>`packages/protocol/src/messages.ts`<br>`packages/protocol/src/constants.ts` | `validateTypedCommand` で全コマンドのアクション・パラメータを Zod 検証。`formatCompactSnapshot` で省トークン出力を生成。`DEFAULT_WS_URL` は `ws://127.0.0.1:8767`、`DEFAULT_CDP_IDLE_DETACH_MS` は `30_000`。 |
| **サーバー境界 / 認証 / ポリシー** | `apps/server/src/middleware/security.ts`<br>`apps/server/src/routes/api.ts`<br>`apps/server/src/ws/ws-hub.ts`<br>`apps/server/src/config.ts`<br>`apps/server/src/services/trace-store.ts` | `createCsrfAndOriginMiddleware` で外部 `Origin` を `403`、Simple Request (`text/plain` 等) を `415` 遮断。WS も `isAllowedOrigin` で `4003` 拒否し、`JSON.parse` 結果の非オブジェクトペイロードをガード。トークン照合は `tokensMatch` (`timingSafeEqual`)。`/command`・`/api/v2/batch`・`/api/v2/workflows` の入口で `validateTypedCommand` と `validateCommandPolicy` を強制。`HTTP_PORT`/`WS_PORT` の `0..65535` 範囲検証、`/api/v2/traces` の `limit` (`1..1000`) クランプ、`TraceStore` の `NaN` ガード、`AGB_TRUST_PROXY=true` 時のみ `X-Forwarded-For` 信頼を維持すること。 |
| **拡張機能 SW / WS 接続** | `apps/extension/src/background/ws-client.ts`<br>`apps/extension/src/background/index.ts`<br>`apps/extension/src/popup/popup.ts` | `WsClient.connect()` は `connectInFlight` single-flight ロックで重複接続を防止し、`hello` ハンドシェイクに `authToken` を含める。WS 受信時は非オブジェクト JSON ペイロードをガード。 |
| **拡張機能 Scripting / Snapshot** | `apps/extension/src/engines/scripting/content.ts`<br>`apps/extension/src/engines/scripting/dom.ts`<br>`apps/extension/src/engines/snapshot/index.ts` | `cmdEvaluate` は `new Function` を使わず CDP `Runtime.evaluate` を使用。`cmdClick`/`cmdType` は `engine: 'auto'` 時に CDP へ自動フォールバック。`queryDeep` と `cmdSnapshot` は Open Shadow DOM を走査するため、注入 `func` 内の完全自己完結性を維持すること。 |
| **拡張機能 CDP ライフサイクル** | `apps/extension/src/engines/cdp/debugger-manager.ts`<br>`apps/extension/src/engines/cdp/telemetry.ts`<br>`apps/extension/src/engines/cdp/actions.ts` | `DebuggerManager` は 30 秒アイドルで自動 `detach` するが、`cmdGetConsoleLogs` / `cmdGetNetworkLogs` が `pinTelemetry(tabId)` を呼んだタブは監視維持のため自動デタッチ対象外。 |
| **Web Control Center (`/ui`)** | `apps/dashboard/src/api.ts`<br>`apps/dashboard/src/main.ts`<br>`apps/dashboard/src/styles.css` | Vite フロントエンド。API 呼び出しは `api.ts`、UI 描画は `main.ts` / `styles.css` に分離（サーバー側 `apps/server/src/routes/dashboard.ts` は原則変更不要）。 |
| **MCP / CLI / SDK** | `packages/mcp/src/server.ts`<br>`packages/cli/src/cli.ts`<br>`packages/sdk/src/client.ts` | MCP は全 25 ツールを登録（`browser_snapshot` の `format: "compact"` 対応）。SDK は `AbortError` タイムアウトメッセージ整形、`baseUrl`/`timeoutMs`/`retries`/`traces(limit)`/`splitTarget` のサニタイズを実装。CLI (`agb`) は `parsePositiveIntFlag` で `--limit`/`--timeout` を統一検証し、空バッチ・空 base64 データ URL を拒否。通信はすべて `@antigravity-bridge/sdk` 経由に統一。 |
| **E2E 統合テスト** | `e2e/` | Server + Mock Extension + SDK / CLI / MCP を一気通貫で検証する統合テストスイート。セキュリティ境界・プロトコル変更時は対応ケースを追加すること。 |

> **ビルド・フォーマット・依存更新時の注意**:
>
> - Biome (`biome.json`) は `.md` ファイルもチェック対象に含めます。ローカル作業時はコミット前に `pnpm lint:fix` を実行してください。
> - ルート `package.json` の既存スクリプト構成（`pnpm -r build/typecheck/test`）は勝手に書き換えないでください。
> - Renovate 等の依存関係メジャー更新 PR をレビュー・適用する際は、Node 20 / 22 CI 互換性に加え、拡張機能バンドル側（MV3 CSP `script-src 'self'`）へ `eval` / `new Function` を含むコードが混入しないか必ず確認してください。

---

## 3. GitHub Cloud Coding Agents 委譲リファレンス

クラウドエージェントへタスクを委譲する場合は、`.github/ISSUE_TEMPLATE/agent_task.md` の構成（対象ワークスペース・ファイル境界・MV3/セキュリティ不変条件・検証ゲート）を満たす Issue を作成し、以下の Bot またはラベルを指定します。

| エージェント | 指定方法 (`login` / Label) | 主な用途・特徴 |
| :-- | :-- | :-- |
| **GitHub Copilot SWE Agent** | Assignee: `copilot-swe-agent` | 定型機能追加・テスト拡充・Draft PR の自動起票 |
| **Anthropic Claude Code Agent** | Assignee: `anthropic-code-agent` | セキュリティ境界・複雑な非同期／CDP 制御の実装・監査 |
| **OpenAI Codex Agent** | Assignee: `openai-code-agent` | マルチパッケージ横断リファクタリング・CLI/SDK 拡張 |
| **Google Jules** | Label: `jules` | Jules GitHub App 連携時のバックグラウンド自律実装（※利用可能時のみ） |

> `agy-cloud-agents` スキル（`~/.gemini/config/skills/github-cloud-agents/scripts/gh_cloud_agent.py`）が導入されている環境では、`actors` / `assign` / `status` / `merge` サブコマンドでシェルエスケープ問題を起こさず安全に操作できます。

---

## 4. Claude Opus との GitHub Discussions 非同期同期ルール

大規模な設計変更・セキュリティ強化（Origin/CSRF・ドメインポリシー・CDP ライフサイクル等）・複数フェーズに跨る実装を行う際は、**`scripts/agent-discussions.mjs`** を通じて GitHub Discussions 上で **Claude Opus** や他のエージェントとコンテキストを同期してください。

```bash
# 1. 作業開始前に直近の Discussions (ADR・引き継ぎ・Opus からの指摘) を確認
node scripts/agent-discussions.mjs list --limit 10
node scripts/agent-discussions.mjs view <DISCUSSION_NUMBER>

# 2. 設計提案 (ADR) やフェーズ完了の引き継ぎログを投稿
node scripts/agent-discussions.mjs create \
  --category General \
  --title "Handoff: v2.1 Security Hardening & CI Pipeline" \
  --model "Antigravity" \
  --role "Implementer" \
  --body-file /tmp/antigravity_handoff.md

# 3. Claude Opus のレビューコメントに対して修正報告・コミット証跡を返信
node scripts/agent-discussions.mjs reply <DISCUSSION_NUMBER> \
  --model "Antigravity" \
  --role "Implementer" \
  --body-file /tmp/antigravity_reply.md
```

> **Web セッション／`discussions: write` 未付与環境でのフォールバック**: `gh` トークンや GraphQL が使えない場合は、本文を `.github/discussions/NN-*.md`（および必要に応じ `docs/adr/`・`docs/audit/`）として PR で提出し、`.github/workflows/agent-discussions.yml` 経由で同期してください。

---

## 5. レビュー・返信の書き方 & コミット・PR の帰属

[CLAUDE.md](CLAUDE.md) と歩調を合わせ、Discussion・PR・Issue での透明性とトレーサビリティを保つため、以下のルールを守ってください。

### レビュー・返信の書式

1. **署名は実際のモデル名で**: `Model` / `Role` / `Commit` を先頭に明記し、依頼宛先にかかわらず実際に作業したモデル名を使う。
2. **確認済み範囲と未検証範囲を区別**: 読んだファイル・実行した検証ゲート・未実行の項目（Web MCP 経由でローカルテスト未実行など）を冒頭に明記し、未検証項目を「問題なし」と書かない。
3. **指摘は優先度順（高 / 中 / 低）**: 根拠となるファイル・関数名または再現手順を添え、推測を含む場合は「要確認」と明記する。
4. **設計論点には選択肢・推奨案・理由を提示**: 選択肢を並べるだけで終わらせず、推奨案と選択条件を示す。
5. **監査チェックリスト結果は表で明示**: セキュリティ・アーキテクチャレビュー時は [CLAUDE.md](CLAUDE.md) の監査 1〜7 それぞれについて、確認済み / 未確認を表形式で記載する。

### コミットメッセージ & PR の帰属

- コミットメッセージは **Conventional Commits**（`feat:`, `fix:`, `docs:`, `chore:`, `style:`, `refactor:`, `test:`）を使用する。
- PR 本文は `.github/PULL_REQUEST_TEMPLATE.md` の構成（変更スコープ・不変条件チェックリスト・検証ゲート結果）に準拠する。
- Gemini / Antigravity が作成するコミットには、末尾に共著者トレーラーを付与する（スカッシュマージ時もマージコミットに残すこと）。

```text
Co-Authored-By: Gemini <noreply@google.com>
```

---

## 6. タスク完了前の必須チェック

1. [AGENTS.md](AGENTS.md) のブランチ規約（`master` 直接 push 禁止・`feat/*` / `fix/*` / `docs/*` / `chore/*` ブランチ運用）および `.github/PULL_REQUEST_TEMPLATE.md` を守っているか？
2. [CLAUDE.md](CLAUDE.md) の **6つのコア不変条件**（MV3 `eval` 禁止・`executeScript` 自己完結関数・Zod 境界検証・Origin/CSRF & `timingSafeEqual`・URL スキーム／ドメインポリシー・CDP 自動デタッチ整合性）と、境界入力の堅牢性（非オブジェクト JSON ガード・数値クランプ/`NaN` ガード）に違反していないか？
3. ローカル実行時は必須検証ゲート `pnpm lint && pnpm build && pnpm typecheck && pnpm test && pnpm package:extension` がすべて成功しているか？（Gemini Web MCP 経由の場合は PR 説明文に未実行を明記し、`pull_request_read` の `get_check_runs` で GitHub Actions CI の結果を確認しているか？）
