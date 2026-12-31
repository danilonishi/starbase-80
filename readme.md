My crappy fork of the excellent **starbase80** (https://github.com/notclickable-jordan/starbase-80)
This branch is **vibe-coded** to add per-user customization, a.k.a, adding, removing and reordering links and categories from the page without need to manually edit the config.json.

DISCLAIMER
This software is provided 'as is' and 'as available', without warranties of any kind, including implied warranties of merchantability and fitness for a particular purpose. ⁠The author is not responsible for any damages arising from its use.

> DR T'ANA: (to Mariner) "You wanna goof around, go work on Starbase 80!"<br />
> JET: "Damn, Starbase 80?!"

# About

A nice looking homepage for Docker containers or any services and links.

No actual integration with Docker. Loads instantly. Dark mode follows your OS.

If you make a change to the config JSON, restart this container and refresh.

Inspired by [Ben Phelps' Homepage](https://gethomepage.dev/) and [Umbrel](https://umbrel.com/). Dedicated to [Star Trek: Lower Decks](https://www.paramountplus.com/shows/star-trek-lower-decks/).

# Docker and source code

- [Docker image](https://hub.docker.com/r/jordanroher/starbase-80)
- [Source code on GitHub](https://github.com/notclickable-jordan/starbase-80)

# Live demo

- [Starbase 80](https://notclickable-jordan.github.io/starbase-80/)

# Preview

<img src="./preview.jpg" alt="Light mode" />

<br />

<img src="./preview-dark.jpg" alt="Dark mode" />

# Docker

## Sample Docker compose

```yaml
services:
    starbase80:
        build: .
        image: starbase-80:local
        env_file: .env
        environment:
            SQLITE_PATH: /data/starbase.sqlite
            TITLE: Starbase 80
            LOGO: /starbase80.jpg
        volumes:
            - ${CONFIG_FILE:-./src/config/config.json}:/app/src/config/config.json:ro
            - ./public/favicon.ico:/app/public/favicon.ico
            - ./public/logo.png:/app/public/logo.png
            - ./public/icons:/app/public/icons
            - starbase80-data:/data
        networks:
            - nextcloud-aio

volumes:
    starbase80-data:

networks:
    nextcloud-aio:
        external: true
```

The existing GitHub Actions workflow runs tests and builds multi-platform images on pushes to `main` or manual dispatch, publishing versioned and `latest` tags to GHCR.

Copy `.env.example` to `.env`, set the OIDC values below, and keep `.env` private. The file is ignored by Git.
Set `CONFIG_FILE` to the base JSON you want mounted into the container; it defaults to the repository's example config.

Pull requests to `main` run tests and build the multi-platform Docker image without publishing it. Pushes to `test-dashboard` run tests and publish `test-<commit>` and `test-latest` images to GHCR. For a parallel server deployment, use `compose.test.yml` with a private `test.env` copied from `test.env.example`; it uses a separate database volume and the `starbase80-test` network alias.

## Authelia OIDC and per-user homepages

Starbase requires an Authelia OpenID Connect client. Register a confidential client with:

- Authorization Code flow and PKCE using `S256`
- Redirect URI: `<PUBLIC_URL>/auth/callback`
- Scopes: `openid`, `profile`, and `email`
- Token endpoint authentication: `client_secret_basic`

For the Authelia client configuration, use `public: false`, enable the `authorization_code` grant and `code` response type, and set `require_pkce: true` with `pkce_challenge_method: S256`. Store Authelia's generated client secret in `.env`; keep only its required hashed form in Authelia's configuration.

Set these variables in `.env`:

| Variable             | Required | Notes                                                                                    |
| -------------------- | -------- | ---------------------------------------------------------------------------------------- |
| `PUBLIC_URL`         | Yes      | The public HTTPS origin, for example `https://home.example.com`, without a trailing path |
| `OIDC_ISSUER`        | Yes      | The issuer URL advertised by Authelia's OpenID Connect discovery document                |
| `OIDC_CLIENT_ID`     | Yes      | The registered Authelia client ID                                                        |
| `OIDC_CLIENT_SECRET` | Yes      | The registered client secret; do not commit it                                           |
| `SESSION_SECRET`     | Yes      | At least 32 random characters used to sign the Starbase session cookie                   |
| `SQLITE_PATH`        | No       | Defaults to `/data/starbase.sqlite`; keep this inside the persistent `/data` volume      |
| `COOKIE_SECURE`      | No       | Defaults to secure cookies; production cannot disable this                               |

The page and its homepage data are protected by Starbase's own OIDC session, even when the reverse proxy also uses Authelia forward authentication. Do not rely on identity headers as authentication. Keep Starbase on the private Caddy Docker network and do not publish its container port on the host.

Each user's settings are keyed by the stable OIDC subject claim and stored in the SQLite database. The base `config.json` remains administrator-managed: users can reorder categories, reorder links, move default links between categories, hide default links, and add/remove their own categories and links. New base entries appear automatically without overwriting personal organization. Changes are saved on the server and follow the user across devices.

Use **Edit homepage** to enter edit mode. Drag categories or links on desktop; on touch devices, use the link up/down buttons and category selector, and the category up/down buttons. Click a link to mark it for removal (click again to restore it), or tap a category heading or its **Hide/Restore** button to hide the entire category and its links. Hidden items stay faded in edit mode until you save; **Cancel editing** discards changes. **Add category** and **Add link** appear below the edit control. For icons, enter a `selfhst-` icon name (the dialog links to the selfh.st catalog and previews the result), or upload a PNG up to 2 MB and 2048×2048 pixels. Uploaded icons are stored in the user's database and are only served to that user.

The displayed user name uses Authelia's forwarded `Remote-Name` or `Remote-User` header, with OIDC profile claims as fallback. The headers are used only for display; OIDC remains the source of the user identity and settings key. Existing sessions refresh the displayed name on their next request through the authenticated reverse proxy.

The named `starbase80-data` volume contains sessions, homepage settings, and uploaded icons. Back up the volume before upgrades. Use a SQLite-aware backup while the service is running, or stop the container before copying the database and its SQLite sidecar files.

## Environment variables

| Variable                 | Required | Default                | Notes                                                                                                                                                                                                  |
| ------------------------ | -------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TITLE                    | True     | My Website             | Set to TITLE= to hide the title                                                                                                                                                                        |
| LOGO                     | True     | /logo.png              | Set to LOGO= to hide the logo                                                                                                                                                                          |
| HEADER                   |          | true                   | Set to false to hide the title and logo                                                                                                                                                                |
| HEADERLINE               |          | true                   | Set to false to turn off the header border line                                                                                                                                                        |
| CATEGORIES               |          | normal                 | Set to "small" for smaller, uppercase category labels                                                                                                                                                  |
| BGCOLOR                  |          | theme(colors.slate.50) | Page background color in light mode. Accepts a hex color (e.g. `#f8fafc`) or a Tailwind color as `var(--color-slate-50)`. Legacy `theme(colors.slate.50)` syntax is still accepted and auto-converted. |
| BGCOLORDARK              |          | theme(colors.gray.950) | Page background color in dark mode. Accepts a hex color or a Tailwind color as `var(--color-gray-950)`. Legacy `theme(colors.gray.950)` syntax is still accepted and auto-converted.                   |
| CATEGORYBUBBLECOLORLIGHT |          | theme(colors.white)    | Background color for category bubbles (if enabled) in light mode. Accepts a hex color or a Tailwind color as `var(--color-white)`. Legacy `theme(colors.white)` syntax is still accepted.              |
| CATEGORYBUBBLECOLORDARK  |          | theme(colors.black)    | Background color for category bubbles (if enabled) in dark mode. Accepts a hex color or a Tailwind color as `var(--color-black)`. Legacy `theme(colors.black)` syntax is still accepted.               |
| NEWWINDOW                |          | true                   | Set to false to not have links open in a new window                                                                                                                                                    |
| THEME                    |          | auto                   | Set to "auto", "light", or "dark" to force a display mode (e.g. dark mode)                                                                                                                             |
| HOVER                    |          | none                   | Set to "underline" for an underline effect on titles when hovering/focusing on that service                                                                                                            |

## Volumes (bind mounts)

| Path                        | Required | Notes                                                                         |
| --------------------------- | -------- | ----------------------------------------------------------------------------- |
| /app/src/config/config.json |          | Base configuration with the administrator-provided categories and links       |
| /app/public/favicon.ico     |          | Website favicon                                                               |
| /app/public/logo.png        |          | Logo in the header                                                            |
| /app/public/icons           |          | Or wherever you want to put them, JSON icon paths are relative to /app/public |
| /data                       | true     | Persistent SQLite database, sessions, and uploaded icons                      |

# Configuration

## Sample config.json

```json
[
	{
		"category": "Services",
		"services": [
			{
				"name": "Archivebox",
				"uri": "https://archivebox.mywebsite.com",
				"description": "Backup webpages",
				"icon": "/icons/archivebox.jpg"
			},
			{
				"name": "Authelia",
				"uri": "https://auth.mywebsite.com",
				"description": "Authentication",
				"icon": "selfhst-authelia"
			},
			{
				"name": "Calibre",
				"uri": "https://calibre.mywebsite.com",
				"description": "eBook library",
				"icon": "/icons/calibre.png"
			}
		]
	},
	{
		"category": "Devices",
		"bubble": true,
		"services": [
			{
				"name": "Router",
				"uri": "http://192.168.1.1/",
				"description": "Netgear Orbi",
				"icon": "/icons/router.png"
			},
			{
				"name": "Home Assistant",
				"uri": "http://homeassistant.local:8123/",
				"description": "Home automation",
				"icon": "home-assistant",
				"iconBubble": false
			},
			{
				"name": "Synology",
				"uri": "http://synology:5000",
				"description": "Network storage",
				"icon": "/icons/synology.png"
			}
		]
	}
]
```

## Category variables

| Name              | Default | Required | Notes                                                                                                                                                     |
| ----------------- | ------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| category          |         |          | Displays above the list of services                                                                                                                       |
| bubble            | false   |          | Shows a bubble around category                                                                                                                            |
| bubbleBGLight     |         |          | Background color for category bubbles. Must be a [Tailwind color](https://tailwindcss.com/docs/background-color) (do not prefix with `bg-`).              |
| bubbleBGDark      |         |          | Background color for category bubbles in dark mode. Must be a [Tailwind color](https://tailwindcss.com/docs/background-color) (do not prefix with `bg-`). |
| iconBubblePadding | false   |          | If `true`, adds a slight padding around each service's icons which are in a bubble.                                                                       |
| services          |         | true     | Array of services                                                                                                                                         |

## Service variables

| Name              | Default | Required | Notes                                                                                                                                                                                                                                                         |
| ----------------- | ------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| name              |         | true     | Title of service                                                                                                                                                                                                                                              |
| uri               |         | true     | Hyperlink to resource                                                                                                                                                                                                                                         |
| hidden            | false   |          | If `true`, the service is skipped entirely instead of being rendered. Handy for temporarily disabling a service without deleting it.                                                                                                                          |
| description       |         |          | 2-3 words which appear below the title                                                                                                                                                                                                                        |
| icon              |         |          | Relative URI, absolute URI, service name ([Dashboard icon](https://github.com/walkxcode/dashboard-icons)), `mdi-` service name ([Material Design icon](https://icon-sets.iconify.design/mdi/)), `selfhst-` icon name [selfh.st icon](https://selfh.st/icons/) |
| iconLight         |         |          | Overrides `icon` when the page is displayed in light mode. Falls back to `icon` if not set.                                                                                                                                                                   |
| iconDark          |         |          | Overrides `icon` when the page is displayed in dark mode. Falls back to `icon` if not set.                                                                                                                                                                    |
| iconBG            |         |          | Background color for icons. Hex code or [Tailwind color](https://tailwindcss.com/docs/background-color) (do not prefix with `bg-`).                                                                                                                           |
| iconColor         |         |          | Only used as the fill color for Material Design icons. Hex code or [Tailwind color](https://tailwindcss.com/docs/background-color) (do not prefix with `bg-`).                                                                                                |
| iconBubble        | true    |          | If `false` the bubble and shadow are removed from the icon                                                                                                                                                                                                    |
| iconBubblePadding | false   |          | Overrides `bubblePadding` set at the category level                                                                                                                                                                                                           |
| iconAspect        | square  |          | Set to `"width"` or `"height"` to constrain the icon to the width or height of the icon, respectively                                                                                                                                                         |
| newWindow         |         |          | Set to `true` or `false` to override the environment variable `NEWWINDOW` for this service                                                                                                                                                                    |

# Icons

## Volume / bind mount

Create a volume or bind mount to a subfolder of `/app/public` and specify a relative path.

```bash
# Your folder
compose.yml
- icons
  - jellyfin.jpg
  - ghost.jpg
  - etc

# Bind mount
./icons:/app/public/icons

# Icon in config.json
"icon": "/icons/jellyfin.jpg"
```

## Dashboard icons

Use [Dashboard icons](https://github.com/walkxcode/dashboard-icons) by specifying a name without any prefix.

```bash
# Icon in config.json
"icon": "jellyfin"
```

## Material design

Use any [Material Design icon](https://icon-sets.iconify.design/mdi/) by prefixing the name with `mdi-`.

Fill the icon by providing an "iconColor."

Use "black" or "white" for those colors.

```bash
# Icon in config.json
"icon": "mdi-cloud",
"iconColor": "black"
```

## Selfh.st icons

Use any [selfh.st icon](https://selfh.st/icons/) by prefixing the name with `selfhst-`.

```bash
# Icon in config.json
"icon": "selfhst-couchdb"
```

## Theme-aware icons

Set `iconLight` and/or `iconDark` to show a different icon depending on light/dark mode. Any icon type (bind mount, Dashboard, Material Design, or selfh.st) can be mixed and matched between the two. If only one is set, `icon` (if present) is used as the fallback for the other mode.

```bash
# Icon in config.json
"icon": "/icons/service.png",
"iconLight": "/icons/service-light.png",
"iconDark": "/icons/service-dark.png"
```

# Change history

## 1.6.7

- Added `iconLight` and `iconDark` service options to show a different icon depending on light/dark mode
- Added a `hidden` service option to temporarily disable a service without deleting it from config.json
- Fixed `getIconColor` cycling through the wrong index, which produced an invalid background class for some icon placeholders
- Fixed a missing space in the header's class list that broke its sizing when `HEADERLINE` is enabled (the default)
- Hardened `docker-entrypoint.sh` against `TITLE`/`LOGO`/color values containing `/` or `&`, which could previously corrupt the build

## 1.6.6

- Fail gracefully with a clear message when the config file contains invalid JSON

## 1.6.5

- Switched to swc/jest
- Updated packages

## 1.6.4

- Added forced light theme option

## 1.6.3

- Fixed faster shutdown on Docker container

## 1.6.2

- Faster shutdown on Docker container

## 1.6.1

- Added `iconBubblePadding` boolean option to categories and services

## 1.6.0

- Added `CATEGORYBUBBLECOLORLIGHT` and `CATEGORYBUBBLECOLORDARK` for greater control of category bubble colors
- Added `category.bubbleBGLight` and `category.bubbleBGDark` to theme individual category bubble background colors

## 1.5.5

- Updated to node:23-slim

## 1.5.4

- Re-added wget to allow for health checks

## 1.5.3

- Added support for [selfh.st](https://selfh.st/icons/) icons

## 1.5.2

- Fixed issue with Material icons having incorrect left margin
- Fixed aspect ratio issues on images

## 1.5.1

- Changed links to be on the entire service object
- Added underline option

## 1.5.0

- Fixed dark mode manual override

## 1.4.2

- Added `apple-touch-icon-precomposed` link

## 1.4.0

- Rewrote the entire application to not use React. Now it's just a Node application that emits static HTML.
- Removed lots of packages

## 1.3.0

- Removed all JavaScript as part of the build step. The image will be slightly larger and take longer to start up and shut down, but the page will be even lighter.

## 1.2.0

- Moved `config.json` bind mount destination to `/app/src/config/config.json` for improved Portainer and volume support. The previous bind mount location will continue to work, but we recommend updating your bind mounts.
