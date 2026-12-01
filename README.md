# MeowSheet Desktop

A separate Windows desktop worksheet for client work, projects, revenue, rentals, invoices, and studio reminders.

## Open and update

Extract the [Windows bootstrap ZIP](https://github.com/getitrendered/meowsheet-desktop/releases/download/v1.0.0/MeowSheet-Windows.zip) and open **MeowSheet.exe**. The launcher opens a dedicated Microsoft Edge app window and uses a SQLite database under the current Windows profile.

MeowSheet checks GitHub on startup and shows release notes in the app when it finds an update. You can also open **Settings → Desktop updates → Check for updates**. Select **Update** to download, then **Sync and restart** to finish saving the local workspace and reopen MeowSheet. The launcher and local database stay in place across app-version updates.

## Publish an app update

1. Update the app files and bump the version in **app/version.json**.
2. Push the commit, then push a matching annotated tag such as **v1.0.2**. Write the user-facing release notes in the tag annotation so they appear on GitHub and in the app.
3. GitHub Actions publishes the app update. Windows clients can then install it from Settings.

The Windows bootstrap is required for first-time setup. Updates to the app files are published separately from the bootstrap executable.

## Data

The public release starts with an empty local workspace. A private bootstrap can include a workbook seed and a read-only Supabase configuration. Any existing local SQLite workspace takes precedence over bundled seed data. Release updates contain application files only.
