# Boss Moves CR

Online store for clothing and accessories, built as a professional storefront with user accounts, a product catalog and a payment gateway. The project is developed in stages: public catalog first, then accounts, cart, checkout and a simple admin panel.

## Tech stack

- [Next.js](https://nextjs.org/) (App Router) with React and TypeScript
- [Tailwind CSS](https://tailwindcss.com/) for styling
- Node.js for the backend logic
- PostgreSQL and authentication through AWS Amplify Gen 3 (planned)
- GitHub Actions for CI

## Getting started

### Requirements

- Node.js 26 (the version is pinned in `.nvmrc`)
- npm (bundled with Node.js)

### Run locally

```bash
npm ci
npm run dev
```

Then open <http://localhost:3000>.

Use `npm ci` instead of `npm install` for a clean setup: it installs exactly the versions in `package-lock.json`.

### Run with the local database

Pages and routes that read data need a local Postgres. The Amplify Gen 3 CLI starts one in Docker, with no AWS account.

Requirements: Docker Desktop running and the AWS CLI with the `aws amplifygen3` command.

```bash
aws amplifygen3 local run    # starts Postgres + auth in Docker, then the dev server
aws amplifygen3 local stop   # stops everything
```

Then <http://localhost:3000/api/health> must answer `{"ok":true}`. The first run downloads a Docker image, so it takes a while. The local password lives in `.secrets/` (git-ignored); never commit it.

## Scripts

| Script                 | What it does                                                             |
| ---------------------- | ------------------------------------------------------------------------ |
| `npm run dev`          | Starts the development server with live reload                           |
| `npm run build`        | Creates the production build and checks types                            |
| `npm run start`        | Serves the production build (run `build` first)                          |
| `npm run lint`         | Runs ESLint to find errors and bad practices                             |
| `npm run typecheck`    | Generates Next.js route types and runs TypeScript without emitting files |
| `npm run format`       | Formats the whole project with Prettier                                  |
| `npm run format:check` | Checks formatting without changing files (used by CI)                    |

## Workflow

1. Never commit directly to `main`. Create a branch from an up-to-date `main`, named `type/short-description` (for example `feat/product-list`).
2. Write commits and PR titles following [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `chore:`, `style:`, `ci:`.
3. Before opening a PR, run `npm run lint`, `npm run typecheck`, `npm run format:check` and `npm run build`.
4. Open a Pull Request with three sections: What, Why and How to verify.
5. The CI workflow must be green before merging. PRs are merged with **Squash and merge**, so the PR title becomes the commit message on `main`.
