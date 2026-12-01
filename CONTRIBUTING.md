# Contributing to antigravity-chrome-bridge

`antigravity-chrome-bridge` へのコントリビューションを歓迎します！  
本プロジェクトは、人間の開発者と複数の AI コーディングエージェント（Antigravity・Claude Code / Opus・OpenAI Codex・GitHub Copilot SWE Agent・Google Jules 等）が協調して開発できるよう設計されたフルスタック・モノレポです。

詳細なアーキテクチャ・拡張境界・セキュリティ不変条件については、以下のドキュメントもあわせて参照してください：

- [AGENTS.md](AGENTS.md) — モノレポ構成・依存関係 DAG・モジュール拡張境界・GitHub Discussions 運用
- [CLAUDE.md](CLAUDE.md) — 6つのコア不変条件（MV3 CSP・自己完結性・Origin/CSRF・`timingSafeEqual`・URL ポリシー・CDP ライフサイクル）
- [GEMINI.md](GEMINI.md) — Antigravity / Gemini 実行ポリシー・レビュー規約・コミット帰属ルール

---

## 1. 開発環境のセットアップ

### 前提条件

- **Node.js**: `20.x` または `22.x`（CI は Node 20 / 22 で検証）
- **pnpm**: `10.x` 以上（`packageManager` フィールド準拠）

### インストールとビルド

```bash
git clone https://github.com/stu2230085-maker/antigravity-chrome-bridge.git
cd antigravity-chrome-bridge
pnpm install
pnpm build
```

---

## 2. ブランチ運用と Pull Request ワークフロー

デフォルトブランチは **`master`**（保護対象）です。`master` への直接 push は禁止されています。

1. 最新の `master` からトピックブランチを作成してください：
   - `feat/<slug>` — 新機能・新規コマンド・MCP ツール・UI 拡張
   - `fix/<slug>` — バグ修正・セキュリティ修正・フレーキーテスト解消
   - `docs/<slug>` — ドキュメント・ADR・テンプレート更新
   - `chore/<slug>` — CI/CD・ビルド設定・依存関係更新
2. 変更を実装し、ローカルで必須検証ゲート（後述）をすべて通過させてください。
3. `master` をターゲットとして Pull Request を作成し、テンプレート（`.github/pull_request_template.md`）に沿って変更概要と検証結果を記載してください。
4. CI（Node 20 & 22）およびレビュー通過後、**Squash Merge** で `master` に取り込まれます。

---

## 3. 必須検証ゲート (Mandatory Verification Gate)

PR を作成・更新する前に、リポジトリルートで以下の 5 段階の検証ゲートをすべてエラー・警告ゼロで通過させてください：

```bash
pnpm lint && pnpm build && pnpm typecheck && pnpm test && pnpm package:extension
```

| コマンド                 | 内容                                                                                                                |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------ |
| `pnpm lint`              | Biome (`biome.json`) によるコードフォーマット・静的解析チェック（`.md` ファイルも対象。自動修正は `pnpm lint:fix`） |
| `pnpm build`             | Turborepo による依存関係 DAG に従った全ワークスペースのビルド                                                       |
| `pnpm typecheck`         | 全ワークスペースの TypeScript 型検査 (`tsc --noEmit`)                                                               |
| `pnpm test`              | 全ユニットテスト + `e2e/` フルスタック統合テストの実行                                                              |
| `pnpm package:extension` | `apps/extension/dist` から配布用拡張 ZIP (`release/antigravity-chrome-bridge-extension-v*.zip`) の生成検証          |

---

## 4. コーディング・セキュリティ規約

- **単一の真実の源 (Single Source of Truth)**: v1/v2 コマンド定義と Zod スキーマは `packages/protocol` に集約し、SDK・CLI・MCP・Server・Extension 間で型を共有してください。
- **Chrome Extension (MV3)**:
  - `eval` / `new Function` / 文字列コード評価は禁止です。
  - `chrome.scripting.executeScript` に渡す `func` は完全に自己完結させてください（外部クロージャ変数やインポートの参照禁止）。
- **セキュリティ境界**:
  - 外部 `Origin` および Simple Request (`text/plain` 等) の遮断、WebSocket の Origin 検証、`timingSafeEqual` によるトークン照合を維持してください。
  - `navigate` 等の URL 入力にはスキーム検証（`http:` / `https:` のみ許可）とドメインポリシーを必ず適用してください。
- **フォーマット**: Biome (`biome.json`) に従います。コミット前に `pnpm lint:fix` を実行してください。

---

## 5. コミットメッセージと Issue / Discussion

- コミットメッセージは [Conventional Commits](https://www.conventionalcommits.org/)（`feat:`, `fix:`, `docs:`, `chore:`, `style:`, `refactor:`, `test:`）を推奨します。
- 設計上の議論（ADR）やマルチエージェント間の引き継ぎには、GitHub Discussions（または `scripts/agent-discussions.mjs`）を活用してください。
