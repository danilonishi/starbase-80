import * as fs from "fs/promises";
import * as path from "path";
import { createHmac, randomBytes, randomUUID } from "crypto";
import Database from "better-sqlite3";
import express, { ErrorRequestHandler, Request, Response } from "express";
import session from "express-session";
import { IndexPage } from "./pages/index";
import {
	buildHomepage,
	HomepageValidationError,
	getBaseCategories,
	normalizeHomepageSettings,
} from "./shared/homepage";
import { IUserHomepageSettings } from "./shared/homepage";
import { PAGEICON, PAGETITLE } from "./variables";

interface IUserSession {
	id: string;
	name: string;
	email?: string;
}

declare module "express-session" {
	interface SessionData {
		user?: IUserSession;
		oidcState?: string;
		oidcNonce?: string;
		oidcCodeVerifier?: string;
	}
}

interface IOpenIdClient {
	authorizationCodeGrant: typeof import("openid-client").authorizationCodeGrant;
	buildAuthorizationUrl: typeof import("openid-client").buildAuthorizationUrl;
	calculatePKCECodeChallenge: typeof import("openid-client").calculatePKCECodeChallenge;
	discovery: typeof import("openid-client").discovery;
	fetchUserInfo: typeof import("openid-client").fetchUserInfo;
	randomNonce: typeof import("openid-client").randomNonce;
	randomPKCECodeVerifier: typeof import("openid-client").randomPKCECodeVerifier;
	randomState: typeof import("openid-client").randomState;
	ClientSecretBasic: typeof import("openid-client").ClientSecretBasic;
}

const publicDirectory = path.join(__dirname, "../public");
const pageTemplatePath = path.join(__dirname, "../index.html");
const sessionCookieName = "starbase80.sid";
const sessionMaxAgeMs = 8 * 60 * 60 * 1000;
const iconMaxBytes = 2 * 1024 * 1024;

function requiredEnvironment(name: string): string {
	const value = process.env[name]?.trim();
	if (!value) {
		throw new Error(`${name} must be set before starting Starbase 80.`);
	}
	return value;
}

function resolvePublicUrl(value: string): URL {
	const url = new URL(value);
	if (url.protocol !== "https:" && process.env.NODE_ENV === "production") {
		throw new Error("PUBLIC_URL must use HTTPS in production.");
	}
	if (url.pathname !== "/" || url.search || url.hash) {
		throw new Error("PUBLIC_URL must be the origin only, without a path, query, or fragment.");
	}
	return url;
}

class SqliteSessionStore extends session.Store {
	constructor(private readonly database: Database.Database) {
		super();
	}

	get(sid: string, callback: (error?: unknown, session?: session.SessionData | null) => void): void {
		try {
			const row = this.database
				.prepare("SELECT data FROM sessions WHERE id = ? AND expires_at > ?")
				.get(sid, Date.now()) as { data: string } | undefined;
			callback(null, row ? (JSON.parse(row.data) as session.SessionData) : null);
		} catch (error) {
			callback(asError(error));
		}
	}

	set(sid: string, value: session.SessionData, callback?: (error?: unknown) => void): void {
		try {
			const expiresAt = value.cookie?.expires
				? new Date(value.cookie.expires).getTime()
				: Date.now() + sessionMaxAgeMs;
			this.database
				.prepare(
					"INSERT INTO sessions (id, expires_at, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET expires_at = excluded.expires_at, data = excluded.data"
				)
				.run(sid, expiresAt, JSON.stringify(value));
			callback?.(null);
		} catch (error) {
			callback?.(asError(error));
		}
	}

	touch(sid: string, value: session.SessionData, callback?: (error?: unknown) => void): void {
		try {
			const expiresAt = value.cookie?.expires
				? new Date(value.cookie.expires).getTime()
				: Date.now() + sessionMaxAgeMs;
			this.database.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?").run(expiresAt, sid);
			callback?.(null);
		} catch (error) {
			callback?.(asError(error));
		}
	}

	destroy(sid: string, callback?: (error?: unknown) => void): void {
		try {
			this.database.prepare("DELETE FROM sessions WHERE id = ?").run(sid);
			callback?.(null);
		} catch (error) {
			callback?.(asError(error));
		}
	}
}

function asError(error: unknown): Error {
	return error instanceof Error ? error : new Error(String(error));
}

function asyncRoute(
	handler: (request: Request, response: Response, next: express.NextFunction) => Promise<void>
): express.RequestHandler {
	return (request, response, next) => {
		void handler(request, response, next).catch(next);
	};
}

function requireAuthenticated(request: Request, response: Response, next: express.NextFunction): void {
	if (!request.session.user) {
		response.status(401).json({ error: "Authentication required." });
		return;
	}
	next();
}

function displayUserName(user: IUserSession): string {
	return user.name === user.id ? "Authenticated user" : user.name;
}

function presentedSessionId(request: Request): string | undefined {
	const cookie = request
		.get("cookie")
		?.split(";")
		.map(value => value.trim())
		.find(value => value.startsWith(`${sessionCookieName}=`));
	if (!cookie) return undefined;

	let value: string;
	try {
		value = decodeURIComponent(cookie.slice(`${sessionCookieName}=`.length));
	} catch {
		return undefined;
	}

	if (!value.startsWith("s:")) return undefined;
	const signatureSeparator = value.lastIndexOf(".");
	return signatureSeparator > 2 ? value.slice(2, signatureSeparator) : undefined;
}

function sessionFingerprint(sessionId: string, key: Buffer): string {
	return createHmac("sha256", key).update(sessionId).digest("hex").slice(0, 12);
}

function autheliaDisplayName(request: Request, userId?: string): string | undefined {
	const name = firstNonEmptyString(request.get("Remote-Name"));
	if (name && name !== userId) return name;
	const username = firstNonEmptyString(request.get("Remote-User"));
	return username === userId ? undefined : username;
}

function firstNonEmptyString(...values: unknown[]): string | undefined {
	return values.find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim();
}

function requireSameOrigin(expectedOrigin: string): express.RequestHandler {
	return (request, response, next) => {
		const origin = request.get("origin");
		if (!origin || origin !== expectedOrigin) {
			response.status(403).json({ error: "Cross-origin requests are not allowed." });
			return;
		}
		next();
	};
}

function getUserSettings(database: Database.Database, userId: string): IUserHomepageSettings {
	const row = database.prepare("SELECT settings FROM homepage_settings WHERE user_id = ?").get(userId) as
		{ settings: string } | undefined;
	const storedSettings = row ? JSON.parse(row.settings) : null;
	return normalizeHomepageSettings(storedSettings);
}

function saveUserSettings(database: Database.Database, userId: string, settings: IUserHomepageSettings): void {
	const referencedIcons = new Set(
		Object.values(settings.customServices)
			.flat()
			.map(service => service.icon)
			.filter((icon): icon is string => typeof icon === "string" && /^\/api\/icons\/[0-9a-f-]{36}$/i.test(icon))
			.map(icon => icon.slice("/api/icons/".length))
	);

	database.transaction(() => {
		database
			.prepare(
				"INSERT INTO homepage_settings (user_id, settings, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET settings = excluded.settings, updated_at = excluded.updated_at"
			)
			.run(userId, JSON.stringify(settings), Date.now());

		if (referencedIcons.size === 0) {
			database.prepare("DELETE FROM user_icons WHERE user_id = ?").run(userId);
			return;
		}

		const placeholders = Array.from(referencedIcons, () => "?").join(", ");
		database
			.prepare(`DELETE FROM user_icons WHERE user_id = ? AND id NOT IN (${placeholders})`)
			.run(userId, ...referencedIcons);
	})();
}

function validatePng(contents: Buffer): void {
	const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
	const ihdrChunk = Buffer.from("IHDR");
	if (
		contents.length < 33 ||
		!contents.subarray(0, 8).equals(pngSignature) ||
		contents.readUInt32BE(8) !== 13 ||
		!contents.subarray(12, 16).equals(ihdrChunk)
	) {
		throw new HomepageValidationError("Upload a valid PNG image.");
	}

	const width = contents.readUInt32BE(16);
	const height = contents.readUInt32BE(20);
	if (width === 0 || height === 0 || width > 2048 || height > 2048) {
		throw new HomepageValidationError("PNG dimensions must be between 1 and 2048 pixels.");
	}
}

async function start(): Promise<void> {
	const oidcIssuer = requiredEnvironment("OIDC_ISSUER");
	const oidcClientId = requiredEnvironment("OIDC_CLIENT_ID");
	const oidcClientSecret = requiredEnvironment("OIDC_CLIENT_SECRET");
	const sessionSecret = requiredEnvironment("SESSION_SECRET");
	const publicUrl = resolvePublicUrl(requiredEnvironment("PUBLIC_URL"));
	if (sessionSecret.length < 32) {
		throw new Error("SESSION_SECRET must contain at least 32 characters.");
	}

	const cookieSecure = process.env.COOKIE_SECURE !== "false";
	if (process.env.NODE_ENV === "production" && !cookieSecure) {
		throw new Error("COOKIE_SECURE cannot be disabled in production.");
	}

	const oidc = (await import("openid-client")) as IOpenIdClient;
	const oidcConfiguration = await oidc.discovery(
		new URL(oidcIssuer),
		oidcClientId,
		oidcClientSecret,
		oidc.ClientSecretBasic(oidcClientSecret)
	);
	const redirectUri = new URL("/auth/callback", publicUrl).toString();

	const databasePath = process.env.SQLITE_PATH || "/data/starbase.sqlite";
	if (databasePath === ":memory:") {
		throw new Error("SQLITE_PATH must point to persistent file storage.");
	}
	process.umask(0o077);
	await fs.mkdir(path.dirname(databasePath), { recursive: true, mode: 0o700 });
	const database = new Database(databasePath);
	try {
		await fs.chmod(databasePath, 0o600);
	} catch (error) {
		database.close();
		throw new Error("Could not restrict access to the Starbase database file.", { cause: error });
	}
	database.pragma("journal_mode = WAL");
	database.pragma("foreign_keys = ON");
	database.exec(`
		CREATE TABLE IF NOT EXISTS sessions (
			id TEXT PRIMARY KEY,
			expires_at INTEGER NOT NULL,
			data TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS homepage_settings (
			user_id TEXT PRIMARY KEY,
			settings TEXT NOT NULL,
			updated_at INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS user_icons (
			id TEXT PRIMARY KEY,
			user_id TEXT NOT NULL,
			image BLOB NOT NULL,
			created_at INTEGER NOT NULL
		);
	`);
	database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());

	const app = express();
	const sessionDiagnosticKey = randomBytes(32);
	app.disable("x-powered-by");
	app.set("trust proxy", 1);
	app.use((request, response, next) => {
		response.setHeader("X-Content-Type-Options", "nosniff");
		response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
		next();
	});
	app.use(
		session({
			name: sessionCookieName,
			secret: sessionSecret,
			store: new SqliteSessionStore(database),
			resave: false,
			saveUninitialized: false,
			cookie: {
				httpOnly: true,
				secure: cookieSecure,
				sameSite: "lax",
				maxAge: sessionMaxAgeMs,
			},
		})
	);
	app.use((request, _response, next) => {
		const name = autheliaDisplayName(request, request.session.user?.id);
		if (request.session.user && name) {
			request.session.user.name = name;
		}
		next();
	});
	app.use(express.json({ limit: "64kb" }));

	app.get(
		"/auth/login",
		asyncRoute(async (request, response) => {
			if (request.session.user) {
				response.redirect("/");
				return;
			}

			const codeVerifier = oidc.randomPKCECodeVerifier();
			const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);
			const state = oidc.randomState();
			const nonce = oidc.randomNonce();
			request.session.oidcState = state;
			request.session.oidcNonce = nonce;
			request.session.oidcCodeVerifier = codeVerifier;
			await saveSession(request);
			const savedSession = database
				.prepare("SELECT data FROM sessions WHERE id = ? AND expires_at > ?")
				.get(request.sessionID, Date.now()) as { data: string } | undefined;
			const savedSessionData = savedSession
				? (JSON.parse(savedSession.data) as session.SessionData)
				: undefined;
			console.info("OIDC login session was saved.", {
				sessionFingerprint: sessionFingerprint(request.sessionID, sessionDiagnosticKey),
				sessionRecordFound: Boolean(savedSession),
				transactionStateSaved: Boolean(
					savedSessionData?.oidcCodeVerifier && savedSessionData.oidcNonce && savedSessionData.oidcState
				),
			});

			const authorizationUrl = oidc.buildAuthorizationUrl(oidcConfiguration, {
				redirect_uri: redirectUri,
				response_type: "code",
				scope: "openid profile email",
				code_challenge: codeChallenge,
				code_challenge_method: "S256",
				state,
				nonce,
			});
			response.redirect(authorizationUrl.toString());
		})
	);

	app.get(
		"/auth/callback",
		asyncRoute(async (request, response) => {
			const { oidcCodeVerifier, oidcNonce, oidcState } = request.session;
			if (!oidcCodeVerifier || !oidcNonce || !oidcState) {
				const cookieSessionId = presentedSessionId(request);
				const storedSession = cookieSessionId
					? (database
							.prepare("SELECT data, expires_at FROM sessions WHERE id = ?")
							.get(cookieSessionId) as { data: string; expires_at: number } | undefined)
					: undefined;
				const storedSessionData = storedSession
					? (JSON.parse(storedSession.data) as session.SessionData)
					: undefined;
				console.warn("OIDC callback could not resume the sign-in session.", {
					sessionCookiePresent: Boolean(cookieSessionId),
					sessionFingerprint: cookieSessionId
						? sessionFingerprint(cookieSessionId, sessionDiagnosticKey)
						: undefined,
					cookieSessionLoaded: Boolean(cookieSessionId && cookieSessionId === request.sessionID),
					sessionRecordFound: Boolean(storedSession),
					sessionRecordExpired: Boolean(storedSession && storedSession.expires_at <= Date.now()),
					transactionStateFound: Boolean(
						storedSession &&
							storedSession.expires_at > Date.now() &&
							storedSessionData?.oidcCodeVerifier &&
							storedSessionData.oidcNonce &&
							storedSessionData.oidcState
					),
				});
				response.status(400).send("The sign-in request expired. Please start again.");
				return;
			}

			const currentUrl = new URL(request.originalUrl, publicUrl);
			const tokens = await oidc.authorizationCodeGrant(oidcConfiguration, currentUrl, {
				expectedState: oidcState,
				expectedNonce: oidcNonce,
				pkceCodeVerifier: oidcCodeVerifier,
			});
			const claims = tokens.claims();
			if (!claims || typeof claims.sub !== "string" || claims.sub.length === 0) {
				throw new Error("The identity provider did not return a valid subject claim.");
			}

			const userInfo = await oidc.fetchUserInfo(oidcConfiguration, tokens.access_token, claims.sub);
			const preferredUsername = firstNonEmptyString(
				userInfo.preferred_username,
				claims.preferred_username,
				userInfo.username,
				claims.username
			);
			const email =
				(typeof userInfo.email === "string" && userInfo.email) ||
				(typeof claims.email === "string" && claims.email) ||
				undefined;
			const name =
				autheliaDisplayName(request, claims.sub) ||
				firstNonEmptyString(userInfo.name, claims.name, userInfo.nickname, claims.nickname) ||
				preferredUsername ||
				email ||
				"Authenticated user";
			if (name === "Authenticated user") {
				console.warn("The OIDC provider returned no username, name, or email profile claims.");
			}

			await regenerateSession(request);
			request.session.user = { id: claims.sub, name, ...(email ? { email } : {}) };
			await saveSession(request);
			response.redirect("/");
		})
	);

	const sendHomepage = asyncRoute(async (request, response) => {
		if (!request.session.user) {
			response.redirect("/auth/login");
			return;
		}

		const settings = getUserSettings(database, request.session.user.id);
		const page = IndexPage({
			icon: PAGEICON,
			title: PAGETITLE,
			userName: displayUserName(request.session.user),
			categories: buildHomepage(settings),
		});
		const template = await fs.readFile(pageTemplatePath, "utf8");
		const root = '<div id="root"></div>';
		if (!template.includes(root)) {
			throw new Error("The homepage template does not contain its root element.");
		}

		response.setHeader("Cache-Control", "no-store");
		response.type("html").send(template.replace(root, `<div id="root">${page}</div>`));
	});
	app.get("/", sendHomepage);
	app.get("/index.html", sendHomepage);

	app.get("/api/homepage", (request, response) => {
		if (!request.session.user) {
			response.status(401).json({ error: "Authentication required." });
			return;
		}

		const settings = getUserSettings(database, request.session.user.id);
		response.setHeader("Cache-Control", "no-store");
		response.json({
			user: { name: displayUserName(request.session.user), email: request.session.user.email },
			settings,
			categories: buildHomepage(settings),
		});
	});

	app.get("/healthz", (_request, response) => {
		response.sendStatus(200);
	});

	app.put("/api/homepage", requireSameOrigin(publicUrl.origin), requireAuthenticated, (request, response, next) => {
		try {
			const user = request.session.user;
			if (!user) {
				response.status(401).json({ error: "Authentication required." });
				return;
			}
			const settings = normalizeHomepageSettings(request.body, getBaseCategories(), true);
			saveUserSettings(database, user.id, settings);
			response.json({ settings });
		} catch (error) {
			if (error instanceof HomepageValidationError) {
				response.status(400).json({ error: error.message });
				return;
			}
			next(error);
		}
	});

	app.post(
		"/api/icons",
		requireSameOrigin(publicUrl.origin),
		requireAuthenticated,
		express.raw({ type: "image/png", limit: iconMaxBytes }),
		(request, response, next) => {
			try {
				const user = request.session.user;
				if (!user) {
					response.status(401).json({ error: "Authentication required." });
					return;
				}
				if (!Buffer.isBuffer(request.body)) {
					response.status(415).json({ error: "Upload a PNG image." });
					return;
				}
				validatePng(request.body);

				const iconId = randomUUID();
				database
					.prepare("INSERT INTO user_icons (id, user_id, image, created_at) VALUES (?, ?, ?, ?)")
					.run(iconId, user.id, request.body, Date.now());
				response.status(201).json({ icon: `/api/icons/${iconId}` });
			} catch (error) {
				if (error instanceof HomepageValidationError) {
					response.status(400).json({ error: error.message });
					return;
				}
				next(error);
			}
		}
	);

	app.get("/api/icons/:id", requireAuthenticated, (request, response) => {
		const user = request.session.user;
		if (!user) {
			response.status(401).end();
			return;
		}
		const row = database
			.prepare("SELECT image FROM user_icons WHERE id = ? AND user_id = ?")
			.get(request.params.id, user.id) as { image: Buffer } | undefined;
		if (!row) {
			response.status(404).end();
			return;
		}
		response.setHeader("Cache-Control", "private, max-age=86400, immutable");
		response.type("png").send(row.image);
	});

	app.use(express.static(publicDirectory, { index: false, fallthrough: true }));
	app.use((request, response) => {
		response.status(404).send("Not found.");
	});

	const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
		if (response.headersSent) {
			return;
		}
		console.error("Starbase request failed:", error);
		if (typeof error === "object" && error !== null && "status" in error) {
			const status = Number(error.status);
			if (status === 413) {
				response.status(413).json({ error: "Uploaded images may not exceed 2 MB." });
				return;
			}
			if (status === 400) {
				response.status(400).json({ error: "The request body is invalid." });
				return;
			}
		}
		response.status(500).json({ error: "The request could not be completed." });
	};
	app.use(errorHandler);

	const port = Number(process.env.SERVER_PORT || 3000);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error("SERVER_PORT must be an integer between 1 and 65535.");
	}
	const server = app.listen(port, "127.0.0.1", () => {
		console.log(`Starbase application server listening on 127.0.0.1:${port}.`);
	});

	const close = () => {
		server.close(error => {
			database.close();
			if (error) {
				console.error("Could not close the Starbase application server cleanly:", error);
				process.exitCode = 1;
			}
		});
	};
	process.on("SIGTERM", close);
	process.on("SIGINT", close);
}

function saveSession(request: Request): Promise<void> {
	return new Promise((resolve, reject) => {
		request.session.save(error => (error ? reject(error) : resolve()));
	});
}

function regenerateSession(request: Request): Promise<void> {
	return new Promise((resolve, reject) => {
		request.session.regenerate(error => (error ? reject(error) : resolve()));
	});
}

start().catch(error => {
	console.error("Could not start Starbase 80:", error);
	process.exitCode = 1;
});
