# 技术栈落地为 TypeScript 单仓库

采用 pnpm workspaces 单仓库：`apps/server`（Fastify + SQLite）、`apps/web`（React + Vite）、`packages/`（共享领域类型与 stub LLM），Vitest 测试，dependency-cruiser 守护模块边界。这是 ADR 0011/0012 的技术落点；选择单一语言与单仓库以延续模块化单体低成本运维的动机，接受 React/Vite/pnpm 生态绑定的代价；只有未来出现独立部署或规模证据时才拆分仓库。
