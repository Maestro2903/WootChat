# Codebase File Structure

```text
project-root
├── .env
├── .env.example
├── .gitignore
├── .npmrc
├── .vscode
│   └── settings.json
├── README.md
├── README.supabase-migration.md
├── apps
│   ├── backend
│   │   ├── backend.log
│   │   ├── dist
│   │   │   ├── config
│   │   │   ├── controllers
│   │   │   ├── index.d.ts
│   │   │   ├── index.js
│   │   │   ├── index.js.map
│   │   │   ├── middleware
│   │   │   ├── routes
│   │   │   ├── services
│   │   │   └── utils
│   │   ├── package.json
│   │   ├── src
│   │   │   ├── config
│   │   │   ├── controllers
│   │   │   ├── generated
│   │   │   ├── index.ts
│   │   │   ├── middleware
│   │   │   ├── routes
│   │   │   ├── services
│   │   │   └── utils
│   │   ├── test-queue-resume.js
│   │   └── tsconfig.json
│   └── frontend
│       ├── .env.local
│       ├── next-env.d.ts
│       ├── next.config.js
│       ├── package-lock.json
│       ├── package.json
│       ├── postcss.config.js
│       ├── public
│       │   └── logo.svg
│       ├── src
│       │   ├── app
│       │   ├── components
│       │   ├── lib
│       │   ├── middleware.ts
│       │   └── utils
│       ├── tailwind.config.js
│       ├── tsconfig.json
│       └── tsconfig.tsbuildinfo
├── docker-compose.yml
├── package.json
├── packages
│   └── shared
│       ├── package.json
│       ├── src
│       │   ├── constants.ts
│       │   ├── index.ts
│       │   ├── types.ts
│       │   └── utils.ts
│       └── tsconfig.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── projectio
│   ├── 01-architecture-report.md
│   ├── 02-security-audit-report.md
│   ├── 03-scalability-report.md
│   ├── 04-technical-debt-report.md
│   ├── 05-refactoring-roadmap.md
│   ├── 06-database-er-diagrams.md
│   ├── 07-sequence-diagrams.md
│   ├── 08-service-dependency-graph.md
│   ├── 09-production-readiness-assessment.md
│   ├── 10-critical-risk-summary.md
│   ├── 11-top-20-production-risks.md
│   ├── 12-top-20-roi-improvements.md
│   ├── 13-file-structure.md
│   └── generate-tree.js
├── scripts
│   ├── build.js
│   ├── create-admin.mjs
│   └── create-admin.ts
├── send-test.js
├── send-test.ts
├── supabase
│   ├── config.toml
│   ├── migrations
│   │   ├── 20260522000001_initial_schema.sql
│   │   ├── 20260522000002_webhook_events.sql
│   │   ├── 20260522000003_add_owner_to_all.sql
│   │   └── 20260522114315_rls_policies.sql
│   └── seed.sql
└── workers
    └── message-worker
        ├── package.json
        ├── src
        │   ├── database.ts
        │   ├── generated
        │   ├── index.ts
        │   ├── processor.ts
        │   ├── safetyEngine.ts
        │   ├── supabase.ts
        │   └── templateEngine.ts
        └── tsconfig.json
```
