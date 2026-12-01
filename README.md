# MeowSheet Desktop

A separate Windows desktop worksheet for client work, projects, revenue, rentals, invoices, and studio reminders.

## Open and update

Extract the [Windows bootstrap ZIP](https://github.com/getitrendered/meowsheet-desktop/releases/download/v1.0.7/MeowSheet-Windows.zip) and open **MeowSheet.exe**. The launcher uses a native Windows window with Microsoft WebView2 and a SQLite database under the current Windows profile. The x64 Windows bootstrap requires the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

MeowSheet checks GitHub on startup and shows release notes in the app when it finds an update. You can also open **Settings → Desktop updates → Check for updates**. Select **Update** to download, then **Sync and restart** to finish saving the local workspace and reopen MeowSheet. The launcher and local database stay in place across app-version updates.

## Publish an app update

1. Update the app files and bump the version in **app/version.json**.
2. Push the commit, then push a matching annotated tag. Use `git tag -a --cleanup=verbatim v1.0.2 -F notes.md` to keep the release-note headings on GitHub and in the app.
3. GitHub Actions publishes the app update. Windows clients can then install it from Settings.

The Windows bootstrap is required for first-time setup and the change from the original Edge app window to the native title bar. Regular app updates are published separately from the bootstrap executable.

Windows notifications flag reminders within 30 minutes of their deadline, overdue reminders, and new app releases. Closing the window keeps MeowSheet running in the tray. Reopen it from Start or the tray icon to return to the same worksheet. To stop it, use the tray icon’s **Quit MeowSheet** command. Windows startup is enabled on first launch and can be changed in **Settings → Windows startup** or in Windows Startup Apps.

**Cat Reaction Ping** includes 51 animated stickers. Open **Settings → Team workspace → Pair MeowSheet PCs**. Generate a code on the first PC, and paste it into **Use this code** on the second. With both PCs running, select a sticker and choose **Send ping**. Supabase Realtime delivers encrypted pings to the online teammate.

## Enable shared worksheet editing

1. In the Supabase project SQL Editor, run [the migration](supabase/shared-workspace.sql) once as the project administrator.
2. In **Pair MeowSheet PCs** on the owner’s PC, select **Copy Supabase setup line**. Run that line in the same SQL Editor to provision an empty workspace for the pairing code.
3. On the owner’s PC select **Share this PC’s worksheet**. On the second PC, use the same pairing code and select **Open shared worksheet**.

Keep the pairing code private. Supabase stores an encrypted copy of the worksheet. If the connection goes down, you can view the last synced copy until it reconnects. Simultaneous saves are checked against the shared version; when a newer copy wins, refresh and reapply your edit.

## Backups and invoices

Open **Settings → Backups → View backups** to see the daily snapshots saved on this PC while MeowSheet is running. Restoring creates a safety snapshot first. A restore in a connected shared workspace updates the worksheet on both PCs.

Set the company logo under **Settings → Business & invoice settings**. Saved invoices open from the **Invoices** tab and can be printed or saved as PDF. Historical line items are reconstructed only when the original import has a unique match.

## Data

The public release starts with an empty local workspace. A private bootstrap can include a workbook seed and a read-only Supabase configuration. Any existing local SQLite workspace takes precedence over bundled seed data. Release updates contain application files only.
