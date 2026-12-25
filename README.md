# Terrarium

**Your settings, as an App you can read and change.** The App that holds a
Team's settings: App permissions, Model keys, Connections, Computers, Team,
Default Apps, Channels, Sites, Selling, API keys, Billing and Avatar. It is an
ordinary App. A Team can update it or turn it off.

## Install

A Team on Fungi has Terrarium from the start. It is also one of the starter Apps
of [Oyster](https://github.com/fungi-computer/oyster). On a deployed Oyster,
run:

```sh
export OYSTER_URL=https://oyster.<your-subdomain>.workers.dev
export OYSTER_OWNER_KEY=<your owner key>
npx @fungi.computer/oyster@latest install-apps --only terrarium
```

On your own Oyster you see the pages an Oyster has: App permissions, Model keys,
Connections, Computers, Channels and API keys.

## How it reaches the Team

The App has one capability, `team.settings`: it may change everything in
Settings as the person using it. Only a Team owner can give an App that
capability or take it away.

Every read and change is a named action from `@fungi.computer/agar/settings`, or
for App permissions from `@fungi.computer/nacre/app-permissions`. The host
answers with the person's own rights and checks them on every call. The App
shows only the pages and buttons the host offers this person.

Some things never pass through the App. New and typed secrets, payments,
sign-ins and full access are asked in the host's own window, on top of Settings.
The App hears how it ended, never what was typed.

## Working on it

```sh
pnpm --filter @fungi.computer/terrarium test
pnpm --filter @fungi.computer/terrarium typecheck
pnpm --filter @fungi.computer/terrarium test:look:browser
```

- `src/pages` holds one folder per page.
- `src/settings.tsx` gives a page the host's actions and what this person may
  use.
- The App uses public packages only, never code from a host.
  `test/public-imports.test.ts` checks that.

## License

MIT

## This repository

This repository is generated from the App's directory in the Fungi monorepo
for each release. Its `@fungi.computer` dependencies are pinned to their
published versions and `pnpm-lock.yaml` resolves them from npm, so
`pnpm install --frozen-lockfile` and `pnpm build` work here, and
`oyster install-apps` builds it. The App's tests share fixtures with the
rest of the monorepo, so they run there and are not part of this repository.
