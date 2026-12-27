# GitHub Year in Code

[简体中文](README.md) · English · [Get my recap](https://github-year-in-code.vercel.app/?lang=en) · [Explore the demo](https://github-year-in-code.vercel.app/?demo=full&lang=en) · [Deployment guide](docs/deployment.md)

[![CI](https://github.com/niuyi1017/github-year/actions/workflows/ci.yml/badge.svg)](https://github.com/niuyi1017/github-year/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-98dfbe)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.9%2B-80c9fc)](package.json)

When was your busiest day? Which project have you worked on the longest? Flip through 16 chapters of commits, open source work, collaborations and public milestones, then save a poster to share.

![A black cat wearing headphones at a laptop on a rooftop at sunset](docs/cover-en.png)

## Try the story

| Chapters | Topics |
| --- | --- |
| 01–04 | Where it began, Your footprint, Your rhythm, Busiest day |
| 05–08 | Latest commit, Your projects, Stargazers, Open source |
| 09–12 | Collaborators, Beyond commits, Your languages, Your reach |
| 13–16 | Trophy room, Through the years, Personal bests, Your yearly title |

Explore 50 in-app badges and 12 pixel characters. Save a 1080 × 1860 PNG of your year, career or badge collection. GitHub's own achievements appear separately.

| Projects | Trophy room | Through the years |
| :---: | :---: | :---: |
| ![Demo projects](docs/private-projects-en.png) | ![Recap badges](docs/trophies-en.png) | ![Public history](docs/timeline-en.png) |

The screenshots show fictional activity. The [live site](https://github-year-in-code.vercel.app/?lang=en) is ready to use with GitHub sign-in. You only need your own GitHub App if you host an instance with authentication.

## Quick start

Open the [offline demo](demo.html) in a browser to explore sample data. For the local web app, run the following command from this directory with Node.js 22.9 or later. No dependency installation is required.

```sh
git clone https://github.com/niuyi1017/github-year.git
cd github-year
npm run local
```

Open the [English home page](http://127.0.0.1:4178/?lang=en), [public demo](http://127.0.0.1:4178/?demo=1&lang=en) or [demo with private projects](http://127.0.0.1:4178/?demo=full&lang=en). Both demos use fictional data. Swipe on a phone, or use the arrow keys, scroll wheel or navigation controls on a desktop.

## Generate a report

On a configured site, choose a year and sign in with GitHub from the home page. The public report requires no installation. The site operator handles app registration once for all visitors.

Signed-in reports load public history and project impact in the background. You can request line counts and GitHub achievements separately. These account features use public records only. A guest lookup by username is limited to public commit activity.

To include private work, start from the home page or add private repositories from the public report.

1. Authorize the site's GitHub App. If it has no access to the repositories you want, install it on the appropriate account and choose **Only select repositories**. An organization may require approval.
2. Return to the report and refresh the repository list. Select 1 to 100 private repositories for this report. The list starts with none selected.
3. Generate the report. The server rechecks the selected IDs against the repositories that [both you and the app can access](https://docs.github.com/en/apps/using-github-apps/authorizing-github-apps). Refresh and reselect if access has changed.

**Review the poster before sharing.** The report shows real private project names. The exported poster hides them, but your GitHub handle, activity dates, times, totals and public project names may still be visible. On a public deployment, the QR code opens the site's home page without including your report.

## Use your own GitHub account locally

With no credentials configured, a direct loopback connection allows a public username lookup, subject to GitHub's anonymous request limits.

For private repositories, leave `.env` absent and start the local registration wizard from the app. Alternatively, run `npm run setup` and open the one-time URL in the terminal. The wizard listens on `127.0.0.1:4179` for up to ten minutes. It uses the [GitHub App manifest flow](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) to create an app that only your account can install.

After you confirm creation on GitHub, the wizard writes the app slug, Client ID and client secret to a new `.env`. It never overwrites an existing file or retains a private key. Restart the main service after using the standalone CLI. If GitHub created the app but setup could not save the file, configure that existing app manually using [.env.example](.env.example).

## Host a site

For Vercel, link a dedicated project, run `npm run build:vercel` and deploy using `vercel deploy --prebuilt --prod`. The browser can query public commits without signing in until authorization is configured. Set the four production values below plus a separate random `SESSION_SECRET` of at least 32 characters and redeploy to enable sign-in. The Vercel adapter only uses a GitHub App. See the [deployment guide](docs/deployment.md) for the optional owner registration wizard.

For GitHub Pages or Cloudflare Pages run `npm run build:pages` and publish only `dist/pages/`. This edition queries the public GitHub REST API directly from the browser and has no private repository access.

### Standalone Node server

Use a dedicated GitHub App and credentials for your deployment. A self-hosted copy needs its own registration. The local wizard creates an owner-only app with a loopback callback.

1. [Register a GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) for **Any account**. Use your HTTPS home page and the exact callback `https://example.com/auth/callback`, replacing the example domain. Disable webhooks, device flow and OAuth during installation. Give only **Contents** and **Metadata** read access.
2. Set `BASE_URL` to the public HTTPS origin, such as `https://example.com`, with no subpath. Inject `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID` and `GITHUB_APP_CLIENT_SECRET` on the server. The callback and poster QR destination both use `BASE_URL`.
3. Run `npm run check:release` with the deployment configuration, then `npm start`. Use one Node process behind an HTTPS reverse proxy to `127.0.0.1:4178`. Preserve the external Host header, disable proxy caching and buffering, and allow 120 seconds for responses. Keep query strings, headers, cookies and bodies out of logs and tracing. Public deployments disable local setup and anonymous lookup.
4. Test login, installation, repository selection and poster sharing with a test account. The release check runs offline, so it cannot verify GitHub settings or credentials. See the [deployment guide with an Nginx example](docs/deployment.md) in Chinese.

A separate legacy OAuth App is optional. When both `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` are set, public sign-ins prefer this app. It must return a [token with no scopes](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps). Private reports still require the GitHub App.

## Privacy and counting rules

- The standalone server keeps the token in memory for up to 30 minutes. Vercel uses a sealed HttpOnly cookie with the same time limit. Signing out removes the browser cookie. A copied cookie may remain valid on another instance until expiry. You can also [adjust repository access](https://github.com/settings/installations), [revoke app authorization](https://github.com/settings/apps/authorizations) or [revoke OAuth access](https://github.com/settings/applications).
- GitHub's Contents permission allows reading source files. The app requests activity metadata and aggregate fields. It does not fetch source files, patches or comment bodies. A previously installed GitHub App may have access to private repositories. Only repositories you select contribute private work to the annual recap. Public history excludes private and internal repository records before aggregation.
- The app counts authored commits from [searchable public default branches](https://docs.github.com/en/search-github/searching-on-github/searching-commits) and the [default branch of each selected private repository](https://docs.github.com/en/rest/commits/commits#list-commits). It counts a SHA once, prioritizes private copies, and groups language totals by each repository's current primary language.
- Dates use the author's timestamp in your browser's time zone. The latest-night comparison rolls over at 4 a.m., so 3 a.m. ranks later than 11 p.m. Calendar dates and streaks still use midnight. Git timestamps do not measure hours worked.
- Search indexing, rate limits, pagination and timeouts can affect coverage. The report flags known partial results. Private queries include a 31-day margin on both sides of the year before filtering by author time. Rebases or cherry-picks outside that window can still be missed.

### Public data in signed-in reports

- **History** uses [GitHub contribution records](https://docs.github.com/en/graphql/reference/users#contributionscollection) per public repository from signup through the chosen year. Contribution days can differ from the default-branch search. The current year is compared with the same date last year, using February 28 for leap day. Repositories are deduplicated by ID. New projects count repositories GitHub attributes to you as creator and owner. External commit projects include repositories owned by other people and organizations. Missing metrics stay blank.
- **Issues, PRs and reviews** count when you opened or submitted them. History counts your PRs [merged during the period](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests). The collaboration view counts the PRs you opened that year that have since merged.
- **Project impact** covers up to 300 public, non-fork repositories you own. [Releases](https://docs.github.com/en/graphql/reference/releases) use publication dates and exclude drafts. Stars, forks and followers are current counts. Annual stars received and [bookmarks](https://docs.github.com/en/rest/activity/starring) only include stars still present. The app checks up to 500 recent public bookmarks.
- **External projects** include public commits, issues, PRs and reviews. The open-source subset uses common licenses GitHub recognizes. Collaborators include people commenting on, reviewing or merging your public work, authors whose PRs you reviewed, and contributors opening PRs on your original projects. The comparison excludes you and bots. Someone absent last year could have worked with you earlier.
- **Lines changed** use [default-branch history](https://docs.github.com/en/graphql/reference/commits) from public repositories found by commit search. The app checks authorship and year and counts each SHA once. Additions and deletions include documentation and generated files. Eight searches and 30 history batches, indexing delays and a 31-day time margin can limit coverage.
- **GitHub achievements** come from your public Achievements page on request. The [reader](server/badges.mjs) extracts names and tiers only. The page may change or be hidden. Unavailable results carry no badge count.

### Local features

Save a follower snapshot explicitly to compare counts between two observations. Your browser stores counts and dates by account. You can clear them at any time. No historical growth is inferred.

The [local k-nearest neighbors classifier](public/insights.mjs) compares activity patterns with hand-labelled examples to suggest a next step. On supported browsers you can ask the built-in [LanguageModel](https://developer.chrome.com/docs/ai/prompt-api) for a letter based only on summary numbers. This may require a model download. The app uses no paid cloud AI service.

## Maintain and package

| Command | Purpose |
| --- | --- |
| `npm test` | Run the Node test suite. |
| `npm run demo` | Rebuild [demo.html](demo.html) after front-end changes. |
| `npm run check:release` | Check the public HTTPS origin, QR generation, app settings and client files locally. |
| `npm run package:source` | Rebuild the demo and use the system `tar` command to pack an explicit file list into `dist/github-year-2.0.0.tgz`. |

The [CI workflow](.github/workflows/ci.yml) runs tests, both builds, source packaging and an offline demo freshness check on Node.js 22 and 24. Deployment is separate. Keep credentials, logs, real reports and private repository data out of commits and release artifacts.

## Project resources

- [Architecture](docs/architecture.md) · [Privacy and data handling](docs/privacy.md) · [Report a security issue privately](SECURITY.md)
- [Report a bug or request a feature](https://github.com/niuyi1017/github-year/issues/new/choose) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md)
- [Changelog](CHANGELOG.md) · [Art and font credits](docs/art.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Original project code is available under the [MIT License](LICENSE). Bundled third-party materials retain their own licenses. This project is independent of GitHub.
