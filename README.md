# MeowSheet Desktop

A separate Windows desktop worksheet for client work, projects, revenue, rentals, invoices, and studio reminders.

## Open and update

Extract the [Windows bootstrap ZIP](https://github.com/getitrendered/meowsheet-desktop/releases/download/v1.0.0/MeowSheet-Windows.zip) and open **MeowSheet.exe**. The launcher opens a dedicated Microsoft Edge app window and uses a SQLite database under the current Windows profile.

Open **Settings → Desktop updates → Check for updates**. **Download and restart** retrieves the verified update from this repository and reopens MeowSheet. The launcher and local database stay in place across app-version updates.

## Publish an app update

1. Update the app files and bump the version in **app/version.json**.
2. Push the commit, then push a matching tag such as **v1.0.1**.
3. GitHub Actions publishes the app update. Windows clients can then install it from Settings.

The Windows bootstrap is required for first-time setup. Updates to the app files are published separately from the bootstrap executable.

## Data

The public release starts with an empty local workspace. A private bootstrap can include a workbook seed and a read-only Supabase configuration. Any existing local SQLite workspace takes precedence over bundled seed data. Release updates contain application files only.
