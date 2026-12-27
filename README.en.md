# GitHub Year in Code

[简体中文](README.md) · English · [Get my recap](https://github-year-in-code.vercel.app/?lang=en) · [Explore the demo](https://github-year-in-code.vercel.app/?demo=full&lang=en) · [Deploy your own site](#deploy-your-own-site)

[![CI](https://github.com/niuyi1017/github-year/actions/workflows/ci.yml/badge.svg)](https://github.com/niuyi1017/github-year/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-98dfbe)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.9%2B-80c9fc)](package.json)

What were you working on at 2 a.m.? Who did you team up with again this year? Explore a year of GitHub activity in 16 illustrated chapters, then save a pixel-art poster of your favorite milestones.

Enjoyed your recap? [Explore the source on GitHub](https://github.com/niuyi1017/github-year) and give the project a **Star**.

![A black cat wearing headphones at a laptop on a rooftop at sunset](docs/cover-en.png)

**[Make your own recap](https://github-year-in-code.vercel.app/?lang=en)**. Choose a year, select **Get my recap** and sign in with GitHub. The public recap requires no app installation. You can add private repositories later.

**Try it without signing in.** The [public demo](https://github-year-in-code.vercel.app/?demo=1&lang=en), [full demo](https://github-year-in-code.vercel.app/?demo=full&lang=en) and screenshots use a fictional account. For offline use, download [demo.html](demo.html) and open it in a browser.

[Run locally](#run-locally) · [What counts](#what-counts) · [Privacy](#privacy-and-sharing) · [Troubleshooting](#faq-and-troubleshooting) · [Contributing](#development-and-contributing)

## Inside the recap

Swipe on a phone, or use the arrow keys, scroll wheel or navigation controls on a desktop. Tap a day on the heatmap or a bar in a chart to see the numbers behind it. Switch between English and Simplified Chinese without fetching the report again.

Tap the music note in the top right to play [After the Commit](public/audio/after-the-commit.mp3). Tap again to pause. Music starts only on request and keeps playing across chapters and language changes. The [offline demo](demo.html) includes the track.

The [homepage](https://github-year-in-code.vercel.app/) defaults to English and the local time zone for your region. In mainland China it uses Simplified Chinese and Beijing time. A link with `?lang=en` or `?lang=zh` takes priority over your saved language. Switching languages leaves your time zone unchanged.

Check **Privacy** on the homepage for the time zone used in your recap. Static sites, the offline demo and sessions without region information use the device time zone to choose defaults. If neither source is available, the app uses English and UTC.

| Chapters | Topics |
| --- | --- |
| 01–04 | Where it began, Your footprint, Your rhythm, Busiest day |
| 05–08 | Latest commit, Your projects, Stargazers, Open source |
| 09–12 | Collaborators, Beyond commits, Your languages, Your reach |
| 13–16 | Trophy room, Through the years, Personal bests, Your yearly title |

| Your projects | Trophy room | Through the years |
| :---: | :---: | :---: |
| ![Project rankings with selected private projects](docs/private-projects-en.png) | ![Recap badges and progress](docs/trophies-en.png) | ![Public contributions by year](docs/timeline-en.png) |

Explore 50 recap badges, discover which of 12 pixel cats represents your year, and save a **1080 × 1860 PNG** of your year, career or badge collection. GitHub’s own achievements appear separately.

### Include private repositories

1. Select **Include private repositories** on the home page or **Add private repos** in a public recap. [Authorize the site’s GitHub App](https://docs.github.com/en/apps/using-github-apps/authorizing-github-apps).
2. If the app needs access, choose **Install app**. On GitHub, choose **Only select repositories** and grant access to the repositories you want. Your organization may require an administrator’s approval.
3. Return to the recap and refresh the list. It starts with nothing selected. Choose 1 to 100 private repositories for this report, then select **Build full recap**. Public commits are included automatically.

Before generating the recap, the server checks each selected ID against the repositories [both you and the installation can access](https://docs.github.com/en/rest/apps/installations). Private work affects only the annual recap and features derived from it. The [additional account insights](#public-insights-after-sign-in) always use public data.

## Run locally

Use **Node.js 22.9 or later**. There are no npm dependencies to install.

```sh
git clone https://github.com/niuyi1017/github-year.git
cd github-year
npm run local
```

Open the [local home page](http://127.0.0.1:4178/?lang=en), [public demo](http://127.0.0.1:4178/?demo=1&lang=en) or [full demo](http://127.0.0.1:4178/?demo=full&lang=en). With no credentials configured, you can enter a GitHub username to try a public commit lookup through the local server. This uses GitHub’s anonymous request quota.

### Enable local sign-in

Leave `.env` absent if you want to use the wizard. On the local home page, choose **Include private repositories → Get my recap → Start local setup**. Alternatively, run `npm run setup` and open the one-time URL printed in the terminal.

The [registration wizard](setup.mjs) listens on `127.0.0.1:4179` for up to ten minutes. Keep the link private. In the same browser, name the app and confirm its creation on GitHub. The [manifest flow](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) creates an app only your personal account can install. The wizard stores the slug, client ID and client secret in a new `.env` and discards the private key. The in-app wizard activates the settings immediately. Restart the local server after using the standalone command.

If you already have an app or the wizard could not save the file, use [.env.example](.env.example) to configure the existing app. Follow the [manual registration settings](#register-a-github-app) with `http://127.0.0.1:4178/` as the homepage, `http://127.0.0.1:4178/auth/callback` as the callback and installation restricted to your account. Restart after changing the file.

## What counts

The [annual recap](server/report.mjs) counts commits you authored, including merge commits. It searches [indexed public default branches](https://docs.github.com/en/search-github/searching-on-github/searching-commits) and reads the [default branch of each selected private repository](https://docs.github.com/en/rest/commits/commits#list-commits).

- **Projects and languages.** A commit SHA counts once. If several repositories contain it, the app gives priority to private copies, then repositories you own, then non-forks. Each repository with a counted commit is a project. Language totals group commits by the repository’s current primary language.
- **Days and nights.** The app converts the author timestamp to the recap’s time zone. Calendar days and streaks roll over at midnight. The latest-night ranking rolls over at 4 a.m., so 3 a.m. ranks later than 11 p.m. The recap shows the actual date. Commit timestamps cannot measure hours worked.
- **Coverage.** GitHub [caps search results per query](https://docs.github.com/en/rest/search/search). The app splits large date ranges across up to 24 public searches when signed in or 9 as a guest. Private repositories share 150 pages of 100 commits. Private queries include a 31-day margin on either side of the year before filtering by author date. Rebases and cherry-picks beyond that margin can be missed.

### Public insights after sign-in

History and impact load in the background. Line counts and GitHub achievements run only on request. Guest lookups cover public commit activity alone.

| Metric | How to read it |
| --- | --- |
| [Career history](server/history.mjs) | [GitHub contribution records](https://docs.github.com/en/graphql/reference/users#contributionscollection) cover public repositories from signup through the chosen year. The current year is compared with the same period last year, using February 28 for leap day. Projects count once per ID. New projects are repositories you created and own. |
| Issues, pull requests and reviews | Activity counts on the date you opened an issue or PR, or submitted a review. History counts your PRs [merged during the period](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests). The collaboration view tracks how many PRs opened by you that year have since merged. |
| [Project impact](server/impact.mjs) | Up to 300 public, non-fork repositories you own. [Releases](https://docs.github.com/en/graphql/reference/releases) use publication dates and exclude drafts. Stars, forks and followers are current totals. Annual stars given and received include only stars still present. The app checks up to 500 recent [public bookmarks](https://docs.github.com/en/rest/activity/starring). |
| Open source and collaboration | External projects include public repositories owned by others where you committed, opened issues or PRs, or reviewed code. The open-source subset requires a recognized license on the app’s list. Collaborators include people who commented on, reviewed or merged your work, authors whose PRs you reviewed, and people who opened PRs on your original projects. The comparison excludes you and bots. “Unseen last year” can include earlier collaborators. |
| Lines changed | The app locates public projects by commit search, then sums [default-branch additions and deletions](https://docs.github.com/en/graphql/reference/commits) by author, year and unique SHA. Documentation and generated files can count. Coverage is limited to eight searches and 30 batches of history. |
| [GitHub achievements](server/badges.mjs) | A request without your token reads names and tiers from your public Achievements page. These reflect current visibility. Hidden achievements or changes to GitHub’s page can leave this section unavailable. |

## Privacy and sharing

**The reader shows real private repository names.** Share an [exported poster](docs/anonymous-share.png) instead of a screenshot. Posters hide private names and names whose visibility is uncertain. Preview the image for your handle, public projects, activity dates, times and totals. A QR code, when present, opens the site’s HTTPS home page without embedding your report.

- **Access.** GitHub’s read-only Contents permission allows access to source files. This project requests metadata and statistics, and does not request source files, diffs or comment bodies. An existing installation may give the app’s user token private access even when you choose a public recap.
- **Storage.** Signed-in requests go through the site’s server. The app stores no reports or selections in a database. Hosts and proxies may keep separate logs. The standalone server keeps tokens in memory. Vercel stores the session in an encrypted `HttpOnly` cookie. Sessions last up to 30 minutes. Signing out clears the browser cookie, but a copied cookie may still work on another instance until expiry.
- **Controls.** You can [change installation access](https://github.com/settings/installations), [revoke GitHub App authorization](https://github.com/settings/apps/authorizations) or [revoke OAuth access](https://github.com/settings/applications). Use the [private reporting instructions](SECURITY.md) for a suspected leak.
- **Follower snapshots.** Select **Save follower count** on two different recaps to compare observations. Your browser keeps up to 400 counts and timestamps per account after sign-out. Choose **Clear saved counts** to remove them. Growth before the first snapshot is unknown.
- **Personal reflections.** A [local k-nearest neighbors classifier](public/insights.mjs) compares your activity with hand-labelled examples. On supported browsers, an optional letter uses the built-in [LanguageModel](https://developer.chrome.com/docs/ai/prompt-api) with summary numbers only. The browser may need to download a model. No cloud AI key is required.

## Deploy your own site

Run commands from the repository root. For sign-in, the operator registers one GitHub App for all visitors. Use a dedicated app for your deployment and a stable HTTPS origin at the domain root.

### Static hosting

Run `npm run build:pages` and publish **only `dist/pages/`** to GitHub Pages, Cloudflare Pages or another static host. This works under a repository subpath, where posters omit the QR code. The browser queries GitHub directly without credentials. This edition supports demos and public username lookups. Sign-in and private repositories require a backend.

### Register a GitHub App

For Vercel or Node, open **Settings → Developer settings → GitHub Apps → New GitHub App** and follow the [GitHub registration guide](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app). Replace `example.com` with your actual domain. Skip this step if you are using the [Vercel wizard](#vercel).

| Setting | Value for a public site |
| --- | --- |
| Homepage URL | `https://example.com/` |
| Callback URL | `https://example.com/auth/callback` with no query parameters |
| Where can this GitHub App be installed? | **Any account** |
| Repository permissions | **Contents → Read-only** and the automatic **Metadata → Read-only**. Leave all other permissions at **No access**. |
| Webhooks, OAuth during installation, device flow and redirect on update | Off. Leave the setup URL blank. |
| Expire user authorization tokens | On |

Generate a client secret. Set the following variables using your host’s production settings or a restricted server-side `.env` as shown in [.env.example](.env.example). Keep secrets out of source control, static files, logs and preview deployments. The app uses an [authorization code with PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). It needs neither a personal access token nor a PEM key.

| Variable | Value |
| --- | --- |
| `BASE_URL` | The exact public origin, e.g. `https://example.com`. The callback and poster QR code use this address. |
| `GITHUB_APP_SLUG` | The slug from `https://github.com/apps/<slug>`. |
| `GITHUB_APP_CLIENT_ID` | The **Client ID** from GitHub App settings. The numeric App ID is a different field. |
| `GITHUB_APP_CLIENT_SECRET` | The generated client secret. Store it as a secret. |
| `SESSION_SECRET` | Vercel only. Generate a separate secret from 32 random bytes, encoded as base64url. Store it as a secret. |
| `PORT` | Standalone Node only. Defaults to `4178` on `127.0.0.1`. |

### Vercel

Use the [Vercel CLI](https://vercel.com/docs/cli) to link a dedicated project. Check the team and project before deploying. The first deployment can run without credentials. In that case, `/api/session` returns `browserLookup: true` and guest queries go directly from the browser to GitHub.

```sh
vercel login
vercel link
npm test
npm run build:vercel
vercel deploy --prebuilt --prod
```

To enable sign-in, choose **one** setup method.

- **Manual setup** works with a custom domain, organization or existing app. Set the five applicable variables above in **Project → Settings → Environment Variables → Production**.
- **The registration wizard** works with a personal GitHub account and an existing production `*.vercel.app` domain. Run `npm run setup:vercel -- https://your-project.vercel.app github-login vercel-team-slug` with your production origin, GitHub username and Vercel team slug. Open the one-time link in your browser within ten minutes, verify the owner and domain, and confirm creation on GitHub. The wizard checks the linked project and writes production variables without overwriting existing settings. If needed, set `VERCEL_CLI` to the native Vercel executable path. If interrupted, check GitHub and Vercel before retrying to avoid creating a duplicate app.

After changing production variables, rerun `npm run build:vercel` and `vercel deploy --prebuilt --prod`. Vercel uses the GitHub App for both sign-in modes.

### Automatic production deployments

On this repository, a push or merge to `main` starts [GitHub Actions](.github/workflows/ci.yml). Both Node.js 22 and 24 must pass verification before **Deploy production** runs. Deployments run one at a time. A job skips publication if its commit is no longer the tip of `main`. Pull requests and manual checks never publish. [View recent runs](https://github.com/niuyi1017/github-year/actions/workflows/ci.yml).

**For your own fork**, first deploy manually to confirm the project and domain. Choose a single deployment method to avoid publishing twice. This workflow works without Vercel’s native Git integration.

1. Under **Settings → Secrets and variables → Actions → Variables**, set `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` from `orgId` and `projectId` in the linked project's local `.vercel/project.json`. Without both variables, the deployment job is skipped.
2. Sign in to the GitHub and Vercel CLIs. From your repository root, create a [Vercel OIDC policy](https://vercel.com/docs/cli/oidc) for this workflow. Replace `TEAM_SLUG` and `PROJECT_ID` with your own values. Check that `gh repo view` identifies your fork.

```sh
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
repo_id=$(gh api "repos/$repo" --jq .id)
vercel oidc-policies create --name github-year-main --scope TEAM_SLUG \
  --project PROJECT_ID --command deploy \
  --issuer https://token.actions.githubusercontent.com \
  --claim "aud=https://github.com/${repo%/*}" --claim "repository=$repo" \
  --claim "repository_id=$repo_id" --claim ref=refs/heads/main \
  --claim event_name=push \
  --claim "workflow_ref=$repo/.github/workflows/ci.yml@refs/heads/main"
```

3. Push a change to `main`. Open **Actions → CI → Deploy production**, then check the production domain and the `sourceCommit` metadata in Vercel. The job exchanges its GitHub identity for short-lived deployment access. Keep the GitHub App and session secrets in Vercel Production. No long-lived Vercel token is needed in GitHub.

Remove either repository variable to pause new deployments. Update the policy if you rename the branch, repository or workflow file.

### Standalone Node server

After setting the production variables, run the following on the host.

```sh
npm test
npm run check:release
npm start
```

The offline release check validates the HTTPS origin, QR generation, required app configuration and client files. It cannot verify the credentials, callback or installation settings with GitHub.

- Run **one Node process** behind an HTTPS reverse proxy to `127.0.0.1:4178`. Login state lives in memory and is lost on restart. Allow outbound HTTPS to `github.com` and `api.github.com`. Public Node deployments disable the local wizard and anonymous username lookup.
- Preserve the external `Host`, `Origin`, cookies, paths and query strings. Disable proxy caching and request/response buffering. Allow 120 seconds for upstream responses. The [deployment guide](docs/deployment.md) includes a complete Nginx example.
- Keep query strings, request and response bodies, headers and cookies out of proxy, CDN and tracing logs. The callback contains a temporary code and state.
- For legacy OAuth App support, set both `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` with the same callback. Public sign-ins then prefer that app and require a [token with no scopes](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps). Private reports still require a GitHub App.

### Verify the deployment

1. Open `/api/session` in a signed-out browser. A fully configured site should return `configured: true`, `fullAvailable: true` and `authenticated: false`. On Vercel, also check `sealedSession: true`. Verify `installUrl` and `shareUrl` point to your app and domain.
2. Use a test account to generate a public recap before installing the app. Then grant access to a test repository and confirm you must select it explicitly. Remove access before generation to verify stale selections are rejected.
3. Check that exported posters hide the test repository’s name and the QR code opens your home page. Sign out, refresh and confirm the session has ended.

## FAQ and troubleshooting

**Why does my total differ from GitHub’s contribution graph?**

The annual view searches default-branch commits by author timestamp. The career view uses GitHub’s public contribution records. They use different dates and inclusion rules. Only the annual view can include selected private commits. Missing historical values stay blank.

**What does “Partial recap” mean?**

Indexing delays, pagination, rate limits and timeouts can leave gaps. Check the warning to see what was collected. Try again later or choose fewer private repositories. If the app cannot verify an empty year, it asks you to retry.

**Why is a private repository missing?**

Check the account, app installation and organization approval, then refresh the list. The server skips suspended installations and installations whose permissions differ from the two read-only permissions above. It reads up to five pages of installations and 50 pages of repositories, with 100 items per page.

**Why does sign-in return to the home page with an error?**

Check that `BASE_URL` matches the browser’s origin and the GitHub callback ends in `/auth/callback`. Use the same browser throughout the ten-minute sign-in window. On Node, check that the proxy preserves `Host` and the same process handles both requests. On Vercel, check the production secrets and redeploy after changes.

**Why do progress updates arrive all at once?**

Reports stream as `application/x-ndjson`. Check buffering and compression on every proxy or CDN in front of `/api/`. The [stream reader](public/progress.mjs) checks the final event for errors even when the HTTP status is 200.

## Development and contributing

| Command | Purpose |
| --- | --- |
| `npm test` | Run the [Node test suite](test/) with simulated GitHub responses. |
| `npm run demo` | Rebuild [demo.html](demo.html) after front-end changes. |
| `npm run package:source` | Rebuild the demo and package the [release file list](release.mjs) with the system `tar` command. The archive is written to `dist/github-year-2.0.0.tgz`. |

[CI](.github/workflows/ci.yml) tests Node.js 22 and 24, builds both deployment targets, checks the source archive and verifies that the offline demo is up to date. For interface changes, test both languages on mobile and desktop.

Issues and pull requests are welcome in English or Chinese. Use fictional examples. Keep real credentials, private repository names, callback URLs and personal reports out of issues and commits.

- [Report a bug or request a feature](https://github.com/niuyi1017/github-year/issues/new/choose) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a security issue privately](SECURITY.md)
- [Architecture](docs/architecture.md) · [Privacy and data handling](docs/privacy.md) · [Deployment guide in Chinese](docs/deployment.md)
- [Changelog](CHANGELOG.md) · [Art and font credits](docs/art.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Original project code is available under the [MIT License](LICENSE). Bundled third-party materials retain their own licenses. This project is independent of GitHub.
