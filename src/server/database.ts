import * as fs from "fs/promises";
import * as path from "path";
import { randomUUID } from "crypto";
import Database from "better-sqlite3";

const backupIntervalMs = 24 * 60 * 60 * 1000;
const backupRetentionCount = 14;
const backupFilePattern = /^starbase-backup-\d{8}T\d{9}Z-[0-9a-f-]{36}\.sqlite$/;
const requiredTables = ["sessions", "homepage_settings", "user_icons"];

interface IBackupFile {
	path: string;
	name: string;
	modifiedAt: number;
}

function checkIntegrity(database: Database.Database): boolean {
	const result = database.pragma("integrity_check") as Array<{ integrity_check: string }>;
	return result.length === 1 && result[0].integrity_check === "ok";
}

function hasRequiredTables(database: Database.Database): boolean {
	const rows = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{
		name: string;
	}>;
	const tables = new Set(rows.map(row => row.name));
	return requiredTables.every(table => tables.has(table));
}

function isDatabaseCorruption(error: unknown): boolean {
	if (!(error instanceof Database.SqliteError)) return false;
	return error.code.startsWith("SQLITE_CORRUPT") || error.code === "SQLITE_NOTADB" || error.code === "SQLITE_FORMAT";
}

async function pathExists(filePath: string): Promise<boolean> {
	try {
		await fs.access(filePath);
		return true;
	} catch (error) {
		if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return false;
		throw error;
	}
}

async function listBackups(directory: string): Promise<IBackupFile[]> {
	const entries = await fs.readdir(directory, { withFileTypes: true });
	const backups: IBackupFile[] = [];
	for (const entry of entries) {
		if (!entry.isFile() || !backupFilePattern.test(entry.name)) continue;
		const backupPath = path.join(directory, entry.name);
		const stat = await fs.stat(backupPath);
		backups.push({ path: backupPath, name: entry.name, modifiedAt: stat.mtimeMs });
	}
	return backups.sort((left, right) => right.name.localeCompare(left.name));
}

async function isValidBackup(backupPath: string): Promise<boolean> {
	let backup: Database.Database | undefined;
	try {
		backup = new Database(backupPath, { readonly: true, fileMustExist: true });
		return checkIntegrity(backup) && hasRequiredTables(backup);
	} catch (error) {
		if (isDatabaseCorruption(error)) return false;
		throw error;
	} finally {
		backup?.close();
	}
}

async function findLatestValidBackup(directory: string, backups?: IBackupFile[]): Promise<IBackupFile | undefined> {
	for (const backup of backups ?? (await listBackups(directory))) {
		if (await isValidBackup(backup.path)) return backup;
		console.warn("Skipping an invalid SQLite backup.", { backup: backup.name });
	}
	return undefined;
}

async function archiveDatabaseFiles(databasePath: string): Promise<string[]> {
	const archiveSuffix = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}`;
	const archivedFiles: string[] = [];
	for (const suffix of ["", "-wal", "-shm", "-journal"]) {
		const source = `${databasePath}${suffix}`;
		const destination = `${databasePath}.corrupt-${archiveSuffix}${suffix}`;
		try {
			await fs.rename(source, destination);
			archivedFiles.push(destination);
		} catch (error) {
			if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") continue;
			throw error;
		}
	}
	return archivedFiles;
}

async function restoreBackup(backupPath: string, databasePath: string): Promise<void> {
	const temporaryPath = `${databasePath}.restore-${randomUUID()}`;
	let temporaryFileExists = false;
	try {
		await fs.copyFile(backupPath, temporaryPath, fs.constants.COPYFILE_EXCL);
		temporaryFileExists = true;
		const restored = new Database(temporaryPath);
		try {
			if (!checkIntegrity(restored) || !hasRequiredTables(restored)) {
				throw new Error("The selected SQLite backup failed validation during restore.");
			}
			restored.pragma("journal_mode = DELETE");
			restored.prepare("DELETE FROM sessions").run();
			if (!checkIntegrity(restored)) {
				throw new Error("The restored SQLite database failed its integrity check.");
			}
		} finally {
			restored.close();
		}
		await fs.chmod(temporaryPath, 0o600);
		const archivedFiles = await archiveDatabaseFiles(databasePath);
		await fs.rename(temporaryPath, databasePath);
		temporaryFileExists = false;
		console.warn("Restored the SQLite database from a verified backup.", {
			backup: path.basename(backupPath),
			archivedFiles: archivedFiles.length,
		});
	} finally {
		if (temporaryFileExists) await fs.rm(temporaryPath, { force: true });
	}
}

function initializeSchema(database: Database.Database): void {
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
}

export async function openStarbaseDatabase(databasePath: string, backupDirectory: string): Promise<Database.Database> {
	await fs.mkdir(path.dirname(databasePath), { recursive: true, mode: 0o700 });
	await fs.mkdir(backupDirectory, { recursive: true, mode: 0o700 });
	await fs.chmod(backupDirectory, 0o700);

	let databaseExists = await pathExists(databasePath);
	let databaseIsEmpty = databaseExists && (await fs.stat(databasePath)).size === 0;
	let databaseSidecarsExist = false;
	if (!databaseExists) {
		for (const suffix of ["-wal", "-shm", "-journal"]) {
			if (await pathExists(`${databasePath}${suffix}`)) {
				databaseSidecarsExist = true;
				break;
			}
		}
	}

	let database: Database.Database | undefined;
	let corruptionReason: unknown = databaseIsEmpty ? new Error("The SQLite database file is empty.") : undefined;
	if (!databaseExists || databaseIsEmpty) {
		const availableBackups = await listBackups(backupDirectory);
		const backup = await findLatestValidBackup(backupDirectory, availableBackups);
		if (backup) {
			await restoreBackup(backup.path, databasePath);
			databaseExists = true;
			databaseIsEmpty = false;
		} else if (!databaseExists && !databaseSidecarsExist && availableBackups.length === 0) {
			database = new Database(databasePath);
		}
	}

	if (databaseExists && !databaseIsEmpty) {
		try {
			database = new Database(databasePath);
			if (!checkIntegrity(database)) {
				corruptionReason = new Error("SQLite integrity_check reported database corruption.");
				database.close();
				database = undefined;
			}
		} catch (error) {
			database?.close();
			database = undefined;
			if (!isDatabaseCorruption(error)) throw error;
			corruptionReason = error;
		}
	}

	if (!database) {
		const backup = await findLatestValidBackup(backupDirectory);
		if (!backup) {
			throw new Error(
				`The SQLite database is damaged and no valid backup exists in ${backupDirectory}. The damaged file has been preserved.`,
				{ cause: corruptionReason }
			);
		}
		await restoreBackup(backup.path, databasePath);
		database = new Database(databasePath);
	}

	try {
		await fs.chmod(databasePath, 0o600);
		initializeSchema(database);
		return database;
	} catch (error) {
		database.close();
		throw error;
	}
}

export class SqliteBackupManager {
	private timer: NodeJS.Timeout | undefined;
	private activeBackup: Promise<void> | undefined;
	private stopped = false;

	constructor(
		private readonly database: Database.Database,
		private readonly backupDirectory: string,
		private readonly retentionCount = backupRetentionCount
	) {}

	async start(): Promise<void> {
		const latestBackup = await findLatestValidBackup(this.backupDirectory);
		const age = latestBackup ? Date.now() - latestBackup.modifiedAt : Number.POSITIVE_INFINITY;
		if (!latestBackup || age >= backupIntervalMs) {
			await this.createBackup();
			this.schedule(backupIntervalMs);
			return;
		}
		this.schedule(backupIntervalMs - age);
	}

	async createBackup(): Promise<void> {
		const timestamp = new Date().toISOString().replace(/[-:.]/g, "");
		const backupName = `starbase-backup-${timestamp}-${randomUUID()}.sqlite`;
		const backupPath = path.join(this.backupDirectory, backupName);
		const temporaryPath = path.join(this.backupDirectory, `.${backupName}.tmp`);
		let temporaryFileExists = false;
		try {
			temporaryFileExists = true;
			await this.database.backup(temporaryPath);
			const backup = new Database(temporaryPath);
			try {
				backup.pragma("journal_mode = DELETE");
				backup.prepare("DELETE FROM sessions").run();
				if (!checkIntegrity(backup) || !hasRequiredTables(backup)) {
					throw new Error("The generated SQLite backup failed validation.");
				}
			} finally {
				backup.close();
			}
			await fs.chmod(temporaryPath, 0o600);
			await fs.rename(temporaryPath, backupPath);
			temporaryFileExists = false;
			console.info("Created verified SQLite backup.", { backup: backupName });
			await this.pruneBackups();
		} finally {
			if (temporaryFileExists) await fs.rm(temporaryPath, { force: true });
		}
	}

	async stop(): Promise<void> {
		this.stopped = true;
		if (this.timer) clearTimeout(this.timer);
		await this.activeBackup;
	}

	private schedule(delay: number): void {
		if (this.stopped) return;
		this.timer = setTimeout(() => {
			this.activeBackup = this.createBackup()
				.catch(error => console.error("Scheduled SQLite backup failed:", error))
				.then(() => {
					this.activeBackup = undefined;
					this.schedule(backupIntervalMs);
				});
		}, delay);
		this.timer.unref();
	}

	private async pruneBackups(): Promise<void> {
		const backups = await listBackups(this.backupDirectory);
		for (const backup of backups.slice(this.retentionCount)) {
			await fs.unlink(backup.path);
		}
	}
}
