My crappy fork of the excellent **starbase80** (https://github.com/notclickable-jordan/starbase-80)
This branch is **vibe-coded** to add per-user customization, a.k.a, adding, removing and reordering links and categories from the page without need to manually edit the config.json.

DISCLAIMER
This software is provided 'as is' and 'as available', without warranties of any kind, including implied warranties of merchantability and fitness for a particular purpose. ⁠The author is not responsible for any damages arising from its use.

New users get a **Homelab** homepage title and the Selfh.st homepage icon. **Shortcuts**, **Management**, and **Content** categories start hidden when present in the base configuration. In **Edit homepage**, change the page title, click or tap a category heading or link, or use the category's **Hide/Restore** control to adjust visibility. Use the red **Remove category** and **Remove link** controls to delete custom items. Hidden categories and links remain faded while editing and are saved with the rest of the user's homepage settings.

## SQLite backup and recovery

Starbase creates a verified SQLite snapshot at startup when no recent backup exists, then creates one every 24 hours. It keeps the 14 newest snapshots under `/backups`; snapshots include per-user homepage settings and uploaded icons, but omit transient login sessions. The default Compose setup mounts this directory separately from the database volume (`./backups` for the main service and `./backups-test` for the test service). Set `BACKUP_DIRECTORY` or `TEST_BACKUP_DIRECTORY` to a protected host directory to choose a different location.

On startup, Starbase checks database integrity. If the database is missing or corrupt, it restores the newest valid snapshot, clears login sessions, and preserves damaged database files with a `.corrupt-<timestamp>` suffix. A fresh installation with no database, backup, or leftover SQLite sidecars initializes a new database. For an existing damaged database or leftover sidecars, Starbase preserves the files and fails to start if no valid backup is available rather than silently replacing user data. Backups and database files are restricted to owner-only permissions.
