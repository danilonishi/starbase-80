import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import Database from "better-sqlite3";
import { openStarbaseDatabase, SqliteBackupManager } from "../../src/server/database";

describe("SQLite backup and recovery", () => {
	let rootDirectory: string;
	let databasePath: string;
	let backupDirectory: string;
	const databases: Database.Database[] = [];

	beforeEach(async () => {
		rootDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "starbase-database-test-"));
		databasePath = path.join(rootDirectory, "data", "starbase.sqlite");
		backupDirectory = path.join(rootDirectory, "backups");
	});

	afterEach(async () => {
		for (const database of databases.splice(0)) {
			if (database.open) database.close();
		}
		await fs.rm(rootDirectory, { recursive: true, force: true });
	});

	async function openDatabase(): Promise<Database.Database> {
		const database = await openStarbaseDatabase(databasePath, backupDirectory);
		databases.push(database);
		return database;
	}

	async function createBackup(database: Database.Database, retentionCount = 14): Promise<void> {
		await new SqliteBackupManager(database, backupDirectory, retentionCount).createBackup();
	}

	async function backupPaths(): Promise<string[]> {
		return (await fs.readdir(backupDirectory))
			.filter(file => file.startsWith("starbase-backup-") && file.endsWith(".sqlite"))
			.map(file => path.join(backupDirectory, file))
			.sort();
	}

	test("creates a verified backup without transient OIDC sessions", async () => {
		const database = await openDatabase();
		database
			.prepare("INSERT INTO homepage_settings (user_id, settings, updated_at) VALUES (?, ?, ?)")
			.run("user-1", '{"categoryOrder":[]}', Date.now());
		database
			.prepare("INSERT INTO user_icons (id, user_id, image, created_at) VALUES (?, ?, ?, ?)")
			.run("icon-1", "user-1", Buffer.from([1, 2, 3]), Date.now());
		database
			.prepare("INSERT INTO sessions (id, expires_at, data) VALUES (?, ?, ?)")
			.run("session-1", Date.now() + 60_000, '{"oidcState":"transient"}');

		await createBackup(database);

		const files = await backupPaths();
		expect(files).toHaveLength(1);
		const backup = new Database(files[0], { readonly: true, fileMustExist: true });
		try {
			expect(backup.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
			expect(backup.prepare("SELECT settings FROM homepage_settings WHERE user_id = ?").get("user-1")).toEqual({
				settings: '{"categoryOrder":[]}',
			});
			expect(backup.prepare("SELECT image FROM user_icons WHERE id = ?").get("icon-1")).toEqual({
				image: Buffer.from([1, 2, 3]),
			});
			expect(backup.prepare("SELECT COUNT(*) AS count FROM sessions").get()).toEqual({ count: 0 });
		} finally {
			backup.close();
		}
	});

	test("restores a corrupt database from the latest valid backup and discards sessions", async () => {
		const database = await openDatabase();
		database
			.prepare("INSERT INTO homepage_settings (user_id, settings, updated_at) VALUES (?, ?, ?)")
			.run("user-1", '{"categoryOrder":["saved"]}', Date.now());
		database
			.prepare("INSERT INTO sessions (id, expires_at, data) VALUES (?, ?, ?)")
			.run("session-1", Date.now() + 60_000, '{"oidcState":"transient"}');
		await createBackup(database);
		database.close();

		await fs.writeFile(databasePath, "not a SQLite database");

		const restored = await openDatabase();
		expect(restored.prepare("SELECT settings FROM homepage_settings WHERE user_id = ?").get("user-1")).toEqual({
			settings: '{"categoryOrder":["saved"]}',
		});
		expect(restored.prepare("SELECT COUNT(*) AS count FROM sessions").get()).toEqual({ count: 0 });
		expect(restored.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
		expect(
			(await fs.readdir(path.dirname(databasePath))).some(file => file.startsWith("starbase.sqlite.corrupt-"))
		).toBe(true);
	});

	test("restores a missing database from a valid backup", async () => {
		const database = await openDatabase();
		database
			.prepare("INSERT INTO homepage_settings (user_id, settings, updated_at) VALUES (?, ?, ?)")
			.run("user-1", '{"restored":true}', Date.now());
		await createBackup(database);
		database.close();
		await fs.rm(databasePath);

		const restored = await openDatabase();

		expect(restored.prepare("SELECT settings FROM homepage_settings WHERE user_id = ?").get("user-1")).toEqual({
			settings: '{"restored":true}',
		});
		expect(restored.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
	});

	test("falls back to an older valid backup when the newest backup is corrupt", async () => {
		const database = await openDatabase();
		database
			.prepare("INSERT INTO homepage_settings (user_id, settings, updated_at) VALUES (?, ?, ?)")
			.run("user-1", '{"version":1}', Date.now());
		await createBackup(database);
		database.prepare("UPDATE homepage_settings SET settings = ? WHERE user_id = ?").run('{"version":2}', "user-1");
		await createBackup(database);
		const files = await backupPaths();
		expect(files).toHaveLength(2);
		await fs.writeFile(files[1], "corrupt newest backup");
		database.close();
		await fs.writeFile(databasePath, "corrupt primary database");

		const restored = await openDatabase();

		expect(restored.prepare("SELECT settings FROM homepage_settings WHERE user_id = ?").get("user-1")).toEqual({
			settings: '{"version":1}',
		});
	});

	test("keeps only the configured number of backups", async () => {
		const database = await openDatabase();
		const manager = new SqliteBackupManager(database, backupDirectory, 2);
		for (let version = 1; version <= 3; version++) {
			database
				.prepare("INSERT OR REPLACE INTO homepage_settings (user_id, settings, updated_at) VALUES (?, ?, ?)")
				.run("user-1", JSON.stringify({ version }), Date.now());
			await manager.createBackup();
		}

		expect(await backupPaths()).toHaveLength(2);
	});

	test("does not replace a corrupt database when no valid backup exists", async () => {
		const corruptContents = "preserve this damaged database";
		await fs.mkdir(path.dirname(databasePath), { recursive: true });
		await fs.writeFile(databasePath, corruptContents);

		await expect(openDatabase()).rejects.toThrow("no valid backup exists");
		expect(await fs.readFile(databasePath, "utf8")).toBe(corruptContents);
	});

	test("does not replace an empty database when no valid backup exists", async () => {
		await fs.mkdir(path.dirname(databasePath), { recursive: true });
		await fs.writeFile(databasePath, "");

		await expect(openDatabase()).rejects.toThrow("no valid backup exists");
		expect((await fs.stat(databasePath)).size).toBe(0);
	});

	test("does not initialize an empty database when SQLite sidecars remain without a backup", async () => {
		await fs.mkdir(path.dirname(databasePath), { recursive: true });
		const walPath = `${databasePath}-wal`;
		await fs.writeFile(walPath, "preserve this SQLite sidecar");

		await expect(openDatabase()).rejects.toThrow("no valid backup exists");
		expect(await fs.readFile(walPath, "utf8")).toBe("preserve this SQLite sidecar");
		expect(
			await fs.access(databasePath).then(
				() => true,
				() => false
			)
		).toBe(false);
	});
});
