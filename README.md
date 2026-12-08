# MeowSheet Desktop

A separate Windows desktop worksheet for client work, projects, revenue, rentals, invoices, and studio reminders.

## Open and update

Extract the [Windows bootstrap ZIP](https://github.com/getitrendered/meowsheet-desktop/releases/download/v1.0.29/MeowSheet-Windows.zip) and open **MeowSheet.exe**. The launcher uses a native Windows window with Microsoft WebView2 and a SQLite database under the current Windows profile. The x64 Windows bootstrap requires the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

MeowSheet checks GitHub on startup and shows release notes in the app when it finds an update. You can also open **Settings → Desktop updates → Check for updates**. Select **Update** to download, then **Sync and restart** to finish saving the local workspace and reopen MeowSheet. The launcher and local database stay in place across app-version updates.

## Publish an app update

1. Update the app files and bump the version in **app/version.json**.
2. Push the commit, then push a matching annotated tag. Use `git tag -a --cleanup=verbatim v1.0.2 -F notes.md` to keep the release-note headings on GitHub and in the app.
3. GitHub Actions publishes the app update. Windows clients can then install it from Settings.

The Windows bootstrap is required for first-time setup and the change from the original Edge app window to the native title bar. Regular app updates are published separately from the bootstrap executable.

The Windows launcher exits when you close the window and removes the app's automatic startup entry. If Tab mode asks for an updated launcher, use **Settings → Desktop updates → Update Windows launcher → Install and restart**. MeowSheet checks the workspace and reopens automatically. Reminders and cat pings run while the app is open.

**Tab mode** uses the v1.0.29 Windows launcher to show open work for the selected client in a small, resizable window that stays on top. Edit service names or statuses directly, and use **Columns** to choose additional fields.

**Cat Reaction Ping** includes 51 animated stickers and uses the same code as the shared worksheet. With both PCs running, select a sticker and choose **Send ping**. Supabase Realtime delivers encrypted pings to the online teammate.

## Enable shared worksheet editing

1. In the Supabase project SQL Editor, run [the migration](supabase/shared-workspace.sql) once as the project administrator.
2. On the owner’s PC, open **Settings → Team workspace → Pair MeowSheet PCs**. Select **Generate code** if there is no existing code. Under **Workspace setup**, select **Copy Supabase setup line** and run it in the same SQL Editor to register this code.
3. On the owner’s PC select **Copy code** to share its worksheet and copy the code. On the second PC, paste that code and select **Join workspace**.

Install v1.0.29 on both PCs to enable save-triggered sync. MeowSheet reads when it opens, when the other PC saves, or when the connection recovers. **Sync now** checks immediately. The v1.0.28 migration allows unchanged checks to reuse the local snapshot.

Keep the pairing code private. Supabase stores an encrypted copy of the worksheet. If the connection goes down, you can view the last synced copy until it reconnects. Simultaneous saves are checked against the shared version; when a newer copy wins, refresh and reapply your edit.

## Backups and invoices

Open **Settings → Backups → View backups** to see the daily snapshots saved on this PC while MeowSheet is running. Restoring creates a safety snapshot first. A restore in a connected shared workspace updates the worksheet on both PCs.

Set the company logo under **Settings → Business & invoice settings**. Saved invoices open from the **Invoices** tab and can be printed or saved as PDF. Historical line items are reconstructed only when the original import has a unique match.

## Client portals on Vercel

1. Run [client-portal.sql](supabase/client-portal.sql) in the workspace project's Supabase SQL Editor. Keep Supabase Realtime public channels enabled for change notifications. The broadcasts carry only a change version.
2. Import this repository into Vercel with the default **Root Directory**, or choose `web-portal`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the workspace project's endpoint and publishable or legacy anon key. Deploy and use the resulting HTTPS domain.
3. Update both Windows PCs. On a group card choose **Actions → Launch online**, enter the HTTPS domain and the design-column heading, then publish. Use **Copy client link** to share the project. People with the link can edit client remarks and upload or paste reference images. Design status comes from MeowSheet.
4. Use **Clear portal media** from the group card's menu to remove all reference photos and thumbnails while retaining the designs and remarks. **Unpublish** revokes both links.

Portal pages start numbering at one and show dates, designs, quantities, statuses, remarks and reference images. Prices, advances, internal totals and payment status are excluded from the portal data. Saved changes to visible fields update the portal. The app does not poll for portal changes, and full-size reference images load on demand.

## Data

The public release starts with an empty local workspace. A private bootstrap can include a workbook seed and a read-only Supabase configuration. Any existing local SQLite workspace takes precedence over bundled seed data. Release updates contain application files only.
