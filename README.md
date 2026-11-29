# xero-command-line

A command-line tool for the Xero API using PKCE OAuth. Authenticates via browser-based login — no client secret required. Supports multiple Xero organisations via named profiles.

> **Alpha** (v0.0.7) — APIs may change.

## Install

```bash
npm install -g @xeroapi/xero-command-line
```

Or try it without installing:

```bash
npx @xeroapi/xero-command-line <command>
```

### From source

```bash
git clone https://github.com/XeroAPI/xero-command-line.git
cd xero-command-line
npm install
npm run build
npm link
```

### Prerequisites

- Node.js >= 18
- A Xero OAuth 2.0 app at [developer.xero.com](https://developer.xero.com/app/manage) (no client secret needed — PKCE handles authentication)
- Set the redirect URI on your OAuth 2.0 PKCE app to `http://localhost:8742/callback`

## Setup

1. **Create a profile** with your Xero app's Client ID:

```bash
xero profile add my-company
# Prompts for Client ID
```

Or pass it inline:

```bash
xero profile add my-company --client-id YOUR_CLIENT_ID
```

2. **Log in** via the browser:

```bash
xero login
```

This opens your browser for Xero's OAuth consent flow. After you authorize, the CLI receives tokens via a local callback server. If your app is connected to multiple organisations, you'll be prompted to select one.

Tokens are encrypted (AES-256-GCM) and cached at `~/.config/xero-command-line/tokens.json`. Tokens refresh automatically when expired.

### Token storage

The CLI encrypts OAuth tokens at rest in `~/.config/xero-command-line/tokens.json`. Where the **encryption key** is stored, from most to least secure:

1. **OS keychain (default in `auto` mode)** — macOS Keychain, Windows Credential Manager, or Linux Secret Service (GNOME Keyring / KWallet via D-Bus). Recommended on desktop systems. No encryption key file is written unless you opt in below.
2. **`XERO_TOKEN_PASSPHRASE`** — Derives the key with scrypt from your passphrase and a local salt file. The raw key is not stored on disk. Set the same value before `xero login` and every later command. Stronger than a file-stored key if you accept managing a secret env var.
3. **`XERO_KEYRING_FILE_BACKUP=1` (opt-in)** — When the keychain accepts a new key, also writes a copy to `~/.config/xero-command-line/.encryption-key` (mode `0600`). If a later command cannot read the keychain (common on **WSL**, **SSH**, or **headless** Linux), the CLI reads this file instead. **Off by default** so macOS/Windows/Linux desktops keep the key keychain-only. Enable only when the keychain is installed but reads are unreliable.
4. **`XERO_KEY_STORAGE=file`** — Store the key only in `.encryption-key` (skip the keychain). Use when no secret service is available; weaker than keychain-only because any process running as your user can read the key file.

| Variable | Values | Default |
|----------|--------|---------|
| `XERO_KEY_STORAGE` | `auto`, `keyring`, `file` | `auto` |
| `XERO_KEYRING_FILE_BACKUP` | `1`, `true`, `yes` | off |
| `XERO_TOKEN_PASSPHRASE` | your passphrase | off |

In `auto` mode without file backup, if the keychain is completely unavailable at login, the CLI still writes `.encryption-key` once so login can succeed — same as a file-only fallback for that session.

On Linux, WSL, or SSH, if login works once and later commands fail with an encryption-key error, the secret service was likely unavailable in that shell. The CLI does **not** delete `tokens.json` on decrypt errors.

**Cache integrity.** Writes to `tokens.json` are atomic (written to a temp file, then renamed into place) and serialised across processes with a short-lived `tokens.json.lock` directory, so parallel commands, scripts, and background token refreshes cannot overwrite each other's profiles. Before every write the previous version is copied to `tokens.json.bak` (mode `0600`). If the CLI reports that the token cache is **corrupted**, that is not token expiry: the file exists but could not be parsed. Restore `tokens.json.bak` over `tokens.json`, or move `tokens.json` aside and run `xero login` for each profile. The CLI never replaces a corrupt cache on its own.

**WSL / headless Linux (recommended: fix the keychain):**

```bash
sudo apt install -y gnome-keyring libsecret-1-0 libsecret-tools dbus-x11

# Add to ~/.bashrc or ~/.zshrc:
if [ -z "$GNOME_KEYRING_CONTROL" ]; then
  eval "$(/usr/bin/gnome-keyring-daemon --start --components=secrets 2>/dev/null)"
fi
```

Verify: `secret-tool lookup service xero-command-line username encryption-key` (after `xero login`).

**WSL with a flaky keychain (login works, later commands fail):**

```bash
export XERO_KEYRING_FILE_BACKUP=1   # add to ~/.bashrc on that machine
xero login
```

**Without any keychain** — use one of:

```bash
export XERO_KEY_STORAGE=file
# or
export XERO_TOKEN_PASSPHRASE='your-secret'
xero login
```

### OAuth scopes

By default, `xero login` requests a broad set of scopes suitable for full read/write CLI usage. To request a narrower scope set — for example a read-only integration — pass `--scope` with a space-separated list of API scopes:

```bash
xero login --scope "accounting.contacts.read accounting.settings.read accounting.invoices.read accounting.payments.read accounting.banktransactions.read accounting.manualjournals.read accounting.reports.balancesheet.read accounting.reports.profitandloss.read accounting.reports.trialbalance.read accounting.reports.aged.read accounting.budgets.read accounting.attachments.read assets.read"
```

Or set the `XERO_SCOPES` environment variable (same space-separated format):

```bash
XERO_SCOPES="accounting.invoices.read accounting.contacts.read" xero login
```
API credentials created before [Xero's March 2026 scope changes](https://developer.xero.com/faq/granular-scopes) where deprecated broader scopes like `accounting.transactions` and `accounting.reports` are available until September 2027 may request those scopes via the `--scope` override as well. `xero login` will request the granular scopes that replaced these deprecated broader scopes by default.

Required OAuth scopes (`openid`, `profile`, `email`, `offline_access`) are always prepended automatically — you only need to list the Xero API scopes your app supports. If you omit `--scope`, behaviour is unchanged from previous releases.

Re-run `xero login` (with or without `--scope`) whenever you change scopes; existing tokens retain the scopes granted at login time.

## Global Flags

Every command that calls the Xero API supports:

| Flag | Description |
|---|---|
| `-p, --profile <name>` | Use a specific profile (defaults to the default profile) |
| `--client-id <id>` | Override profile with an inline client ID |
| `--json` | Output raw JSON (for piping/scripting) |
| `--csv` | Output as CSV |
| `--toon` | Output as [TOON](https://github.com/toon-format/toon) (compact, LLM-friendly) |

Environment variables `XERO_PROFILE` and `XERO_CLIENT_ID` are also supported. Token storage can be tuned with `XERO_KEY_STORAGE`, `XERO_KEYRING_FILE_BACKUP`, and `XERO_TOKEN_PASSPHRASE` (see [Token storage](#token-storage)). The `xero login` command additionally accepts `XERO_SCOPES` (see [OAuth scopes](#oauth-scopes) above).

## Finding IDs

Most commands that reference contacts, invoices, or accounts require a Xero GUID (e.g., `edc74793-8d7e-4bf2-9e63-146dc4c675a2`). Use the list commands to find IDs:

```bash
xero contacts list --search "Acme"   # find a contact ID
xero accounts list                    # find account codes
xero invoices list                    # find invoice IDs
xero assets types list                # find asset type IDs
```

## Commands

### Profile Management

```bash
# Add a profile (first profile becomes the default)
xero profile add acme-corp

# List all profiles
xero profile list

# Set the default profile
xero profile set-default acme-corp

# Replace an existing profile's Client ID
xero profile add acme-corp --force

# Remove a profile
xero profile remove acme-corp
```

### Login & Logout

```bash
xero login
xero login --profile acme-corp
xero login --scope "accounting.contacts.read accounting.invoices.read"   # see OAuth scopes above

# Clear the cached tokens for a profile
xero logout
xero logout --profile acme-corp
```

### Organisation

```bash
xero org details
xero org details --json
```

### Contacts

```bash
# List contacts
xero contacts list
xero contacts list --search "Acme"
xero contacts list --page 2 --json

# Create a contact
xero contacts create --name "Acme Corp" --email acme@example.com --phone "+1234567890"
xero contacts create --file contact.json

# Update a contact
xero contacts update --contact-id 00000000-0000-0000-0000-000000000001 --name "Acme Corporation" --email new@acme.com
xero contacts update --contact-id 00000000-0000-0000-0000-000000000001 --first-name Jane --last-name Doe --phone "+1234567890"
xero contacts update --file contact-update.json
```

### Contact Groups

```bash
xero contact-groups list
xero contact-groups list --group-id 00000000-0000-0000-0000-000000000001
```

### Accounts

```bash
# List the chart of accounts
xero accounts list
xero accounts list --json

# Create an account
xero accounts create --name "Travel Expenses" --code 420 --type EXPENSE
xero accounts create --name "Travel Expenses" --code 420 --type EXPENSE --tax-type INPUT2 --description "Flights and accommodation" --show-in-expense-claims
xero accounts create --file account.json

# Create a bank or credit card account (a bank account number is required; a code is optional)
xero accounts create --name "Cheque Account" --type BANK --bank-account-number 12-1234-1234567-00
xero accounts create --name "Company Card" --type BANK --bank-account-number 4111 --bank-account-type CREDITCARD --currency-code NZD

# Update an account (only the fields you pass are changed)
xero accounts update --account-id 00000000-0000-0000-0000-000000000001 --name "Sales account" --tax-type OUTPUT2
xero accounts update --file account-update.json

# Archive an account
xero accounts update --account-id 00000000-0000-0000-0000-000000000001 --status ARCHIVED
```

- Account types: `BANK`, `CURRENT`, `CURRLIAB`, `DEPRECIATN`, `DIRECTCOSTS`, `EQUITY`, `EXPENSE`, `FIXED`, `INVENTORY`, `LIABILITY`, `NONCURRENT`, `OTHERINCOME`, `OVERHEADS`, `PREPAYMENT`, `REVENUE`, `SALES`, `TERMLIAB`, `PAYG`.
- An account's type can be changed with `accounts update --type`, as long as its tax type is valid for the new type (pass `--tax-type` in the same command if not); an account cannot be changed to `BANK`.
- Accounts are created and updated one at a time. Codes are at most 10 characters and names at most 150.
- `--bank-account-number`, `--bank-account-type` (`BANK` or `CREDITCARD`) and `--currency-code` apply to `BANK` accounts only. For a `CREDITCARD` account the number must be the last 4 digits of the card. PayPal accounts cannot be created through the API, and the bank account type cannot be changed after creation. The currency must be one the organisation has enabled (`xero currencies list`); Xero does not apply a currency change to an existing account, and the CLI warns when that happens.
- Archiving must be its own update: `--status ARCHIVED` cannot be combined with other changes.
- Xero switches "show in expense claims" and "enable payments" off on any update that leaves them out, so `accounts update` reads the account first and re-sends their current values unless you pass the flags (bank accounts don't have these settings).
- Other flags on create and update: `--enable-payments-to-account`, `--show-in-expense-claims`, `--add-to-watchlist` (each also accepts a `--no-` form).

### Invoices

```bash
# List invoices
xero invoices list
xero invoices list --contact-id 00000000-0000-0000-0000-000000000001
xero invoices list --invoice-number INV-0001
xero invoices list --page 2 --csv
xero invoices list --page-size 50

# Download an invoice PDF to a file
xero invoices pdf --invoice-id 00000000-0000-0000-0000-000000000001 --output invoice.pdf
xero invoices pdf --invoice-id 00000000-0000-0000-0000-000000000001 --output invoice.pdf --json

# Stream an invoice PDF to stdout
xero invoices pdf --invoice-id 00000000-0000-0000-0000-000000000001 --output - > invoice.pdf

# Retrieve the customer-facing online invoice URL
xero invoices online-url --invoice-id 00000000-0000-0000-0000-000000000001
xero invoices online-url --invoice-id 00000000-0000-0000-0000-000000000001 --json

# Create an invoice (inline flags for a single line item)
xero invoices create --contact-id 00000000-0000-0000-0000-000000000001 --type ACCREC \
  --description "Consulting" --quantity 10 --unit-amount 150 \
  --account-code 200 --tax-type OUTPUT2
xero invoices create --contact-id 00000000-0000-0000-0000-000000000001 --type ACCREC \
  --item-code WIDGET --description "Widget" --quantity 2 --unit-amount 29.99 \
  --account-code 200 --date 2025-06-15 --reference "PO-1234"

# Create an invoice (JSON file for multiple line items)
xero invoices create --file invoice.json

# Update a draft invoice
xero invoices update --invoice-id 00000000-0000-0000-0000-000000000001 --reference "Updated ref"
xero invoices update --invoice-id 00000000-0000-0000-0000-000000000001 --date 2025-06-15 --due-date 2025-07-15
xero invoices update --invoice-id 00000000-0000-0000-0000-000000000001 --contact-id 00000000-0000-0000-0000-000000000002
xero invoices update --file invoice-update.json
```

`invoices pdf` requires both `--invoice-id` and `-o, --output`. Parent directories are created automatically. Use `--output -` only when redirecting or piping stdout; binary PDF output cannot be combined with `--json`, `--csv`, or `--toon` and is refused when stdout is an interactive terminal. File output supports all structured output flags and reports the saved path, content type, and byte count.

`invoices online-url` calls Xero's dedicated `GET /Invoices/{InvoiceID}/OnlineInvoice` endpoint. Xero provides online invoice URLs only for non-draft `ACCREC` sales invoices. The command does not reuse the invoice `url` field returned by `invoices list`, which is a source-document link rather than the customer-facing online invoice URL. If Xero has not made an online URL available, the command exits successfully with a clear message; structured output returns `available: false`.

<details>
<summary>Example invoice.json</summary>

```json
{
  "contactId": "00000000-0000-0000-0000-000000000001",
  "type": "ACCREC",
  "date": "2025-06-15",
  "reference": "REF-001",
  "lineItems": [
    {
      "description": "Consulting",
      "quantity": 10,
      "unitAmount": 150,
      "accountCode": "200",
      "taxType": "OUTPUT2"
    },
    {
      "description": "Travel",
      "quantity": 1,
      "unitAmount": 500,
      "accountCode": "200",
      "taxType": "OUTPUT2"
    }
  ]
}
```

</details>

### Quotes

```bash
# List quotes
xero quotes list
xero quotes list --contact-id 00000000-0000-0000-0000-000000000001
xero quotes list --quote-number QU-0001
xero quotes list --page 2

# Create a quote
xero quotes create --file quote.json
xero quotes create --contact-id 00000000-0000-0000-0000-000000000001 --title "Project Quote" \
  --date 2025-12-30 --description "Web design" --quantity 1 --unit-amount 5000 \
  --account-code 200 --tax-type OUTPUT2
xero quotes create --contact-id 00000000-0000-0000-0000-000000000001 --title "Project Quote" \
  --summary "Website redesign" --terms "50% deposit on acceptance" --reference "Q-REF-1" \
  --description "Web design" --quantity 1 --unit-amount 5000 --account-code 200

# Update a draft quote
xero quotes update --quote-id 00000000-0000-0000-0000-000000000001 --contact-id 00000000-0000-0000-0000-000000000002 \
  --date 2025-12-30 --expiry-date 2026-01-30 --title "Project Quote v2" \
  --summary "Revised scope" --terms "Net 30" --reference "Q-REF-2"
xero quotes update --file quote-update.json
```

Xero requires the contact and date on every quote update, so pass `--contact-id` and `--date` (or include them in the file) even when they are not changing.

### Credit Notes

```bash
# List credit notes
xero credit-notes list
xero credit-notes list --contact-id 00000000-0000-0000-0000-000000000001 --page 2
xero credit-notes list --credit-note-number CN-0001

# Create a credit note
xero credit-notes create --file credit-note.json
xero credit-notes create --contact-id 00000000-0000-0000-0000-000000000001 \
  --description "Refund" --quantity 1 --unit-amount 100 \
  --account-code 200 --tax-type OUTPUT2 --reference "Refund for INV-0001"

# Update a draft credit note
xero credit-notes update --credit-note-id 00000000-0000-0000-0000-000000000001 --reference "Updated ref" --date 2025-06-15
xero credit-notes update --credit-note-id 00000000-0000-0000-0000-000000000001 --contact-id 00000000-0000-0000-0000-000000000002
xero credit-notes update --file credit-note-update.json
```

### Manual Journals

```bash
# List manual journals
xero manual-journals list
xero manual-journals list --manual-journal-id 00000000-0000-0000-0000-000000000001
xero manual-journals list --modified-after 2025-01-01
xero manual-journals list --page 2

# Create a manual journal (requires JSON file — minimum 2 lines)
xero manual-journals create --file journal.json

# Update a draft manual journal
xero manual-journals update --file journal-update.json
```

<details>
<summary>Example journal.json</summary>

```json
{
  "narration": "Reclassify office supplies",
  "journalLines": [
    { "accountCode": "200", "lineAmount": 100, "description": "Debit" },
    { "accountCode": "400", "lineAmount": -100, "description": "Credit" }
  ]
}
```

</details>

### Bank Transactions

```bash
# List bank transactions
xero bank-transactions list
xero bank-transactions list --bank-account-id 00000000-0000-0000-0000-000000000001
xero bank-transactions list --bank-transaction-id 00000000-0000-0000-0000-000000000003
xero bank-transactions list --page 2

# Create a bank transaction
xero bank-transactions create --file bank-transaction.json
xero bank-transactions create --type SPEND --bank-account-id 00000000-0000-0000-0000-000000000001 \
  --contact-id 00000000-0000-0000-0000-000000000002 --description "Office supplies" \
  --quantity 1 --unit-amount 50 --account-code 429 --tax-type INPUT2 \
  --date 2025-06-15 --reference "Stationery"

# Update a bank transaction
xero bank-transactions update --bank-transaction-id 00000000-0000-0000-0000-000000000003 --reference "Updated ref" --date 2025-06-16
xero bank-transactions update --bank-transaction-id 00000000-0000-0000-0000-000000000003 --type RECEIVE --contact-id 00000000-0000-0000-0000-000000000002
xero bank-transactions update --file bank-transaction-update.json
```

Transaction types: `RECEIVE` (money in) and `SPEND` (money out).

### Attachments

Files can be attached to invoices, credit notes, bank transactions, quotes, contacts, accounts and manual journals. Each supports `upload`, `list` and `download`; the Xero API cannot delete attachments.

Supported file types: `.pdf`, `.png`, `.jpg`/`.jpeg`, `.gif`, `.webp`, `.xml`, `.csv`, `.txt`. Maximum 25MB per file, up to 10 attachments per resource.

```bash
# Upload
xero invoices attachments upload --invoice-id <ID> --file receipt.pdf
xero invoices attachments upload --invoice-id <ID> --file receipt.pdf --include-online
xero credit-notes attachments upload --credit-note-id <ID> --file credit.pdf --include-online
xero bank-transactions attachments upload --bank-transaction-id <ID> --file statement.pdf
xero quotes attachments upload --quote-id <ID> --file scope.pdf
xero contacts attachments upload --contact-id <ID> --file contract.pdf
xero accounts attachments upload --account-id <ID> --file policy.pdf
xero manual-journals attachments upload --manual-journal-id <ID> --file workings.csv

# List (shows attachment ID, file name, MIME type, size and URL)
xero invoices attachments list --invoice-id <ID>
xero credit-notes attachments list --credit-note-id <ID>
xero bank-transactions attachments list --bank-transaction-id <ID>
xero quotes attachments list --quote-id <ID>
xero contacts attachments list --contact-id <ID>
xero accounts attachments list --account-id <ID>
xero manual-journals attachments list --manual-journal-id <ID>

# Download (--output takes a file path or a directory; defaults to the current directory)
xero invoices attachments download --invoice-id <ID> --attachment-id <ATTACHMENT_ID>
xero invoices attachments download --invoice-id <ID> --attachment-id <ATTACHMENT_ID> --output ./downloads/
xero credit-notes attachments download --credit-note-id <ID> --attachment-id <ATTACHMENT_ID>
xero bank-transactions attachments download --bank-transaction-id <ID> --attachment-id <ATTACHMENT_ID>
xero quotes attachments download --quote-id <ID> --attachment-id <ATTACHMENT_ID>
xero contacts attachments download --contact-id <ID> --attachment-id <ATTACHMENT_ID>
xero accounts attachments download --account-id <ID> --attachment-id <ATTACHMENT_ID>
xero manual-journals attachments download --manual-journal-id <ID> --attachment-id <ATTACHMENT_ID>
```

`--include-online` (invoices and credit notes only) makes the attachment visible to the customer in the online invoice or credit note view.

### Payments

```bash
# List payments
xero payments list
xero payments list --invoice-id 00000000-0000-0000-0000-000000000001
xero payments list --invoice-number INV-0001
xero payments list --reference "Payment ref"
xero payments list --payment-id 00000000-0000-0000-0000-000000000004
xero payments list --page 2

# Create a payment
xero payments create --invoice-id 00000000-0000-0000-0000-000000000001 --account-id 00000000-0000-0000-0000-000000000002 --amount 500
xero payments create --invoice-id 00000000-0000-0000-0000-000000000001 --account-id 00000000-0000-0000-0000-000000000002 --amount 500 --date 2025-06-15 --reference "Deposit"
xero payments create --file payment.json
```

### Items

```bash
# List items
xero items list
xero items list --page 2

# Create an item
xero items create --code WIDGET --name "Widget" --sale-price 29.99
xero items create --code WIDGET --name "Widget" --description "Standard widget" --sale-price 29.99 --purchase-price 12.50
xero items create --file item.json

# Update an item
xero items update --item-id 00000000-0000-0000-0000-000000000001 --code WIDGET --name "Updated Widget"
xero items update --item-id 00000000-0000-0000-0000-000000000001 --code WIDGET --name "Widget" --description "Standard widget" --sale-price 34.99 --purchase-price 14
xero items update --file item-update.json
```

### Fixed Assets

Uses the [Xero Assets API](https://developer.xero.com/documentation/api/assets/overview). Requires the `assets` scope (or `assets.read` for the read-only commands) — if you logged in before this was added, assets commands fail with a 401 until you run `xero login` again.

```bash
# List assets (one status at a time; defaults to REGISTERED)
xero assets list
xero assets list --status DRAFT
xero assets list --status DISPOSED --order-by DisposalDate --sort-direction desc
xero assets list --filter-by "laptop" --page 2 --page-size 50

# Show a single asset, including depreciation settings
xero assets get --asset-id 00000000-0000-0000-0000-000000000001

# Create a draft asset
xero assets create --name "MacBook Pro" --asset-number FA-0041
xero assets create --name "Delivery Van" --asset-number FA-0042 \
  --asset-type-id 00000000-0000-0000-0000-000000000001 \
  --purchase-date 2026-01-15 --purchase-price 42000 \
  --depreciation-method StraightLine --averaging-method ActualDays \
  --effective-life-years 5 --depreciation-calculation-method Life \
  --depreciation-start-date 2026-02-01
xero assets create --file asset.json

# Update an asset (only the fields you pass are changed)
xero assets update --asset-id 00000000-0000-0000-0000-000000000001 --name "Delivery Van (2026)"
xero assets update --asset-id 00000000-0000-0000-0000-000000000001 --purchase-price 41500 --depreciation-rate 20
xero assets update --file asset-update.json

# List, create and update asset types
xero assets types list
xero assets types create --name "Computer Equipment" \
  --fixed-asset-account-id 00000000-0000-0000-0000-000000000001 \
  --depreciation-expense-account-id 00000000-0000-0000-0000-000000000002 \
  --accumulated-depreciation-account-id 00000000-0000-0000-0000-000000000003 \
  --depreciation-method StraightLine --averaging-method ActualDays \
  --depreciation-rate 25 --depreciation-calculation-method Rate
xero assets types create --file asset-type.json
xero assets types update --asset-type-id 00000000-0000-0000-0000-000000000001 --depreciation-rate 40
xero assets types update --file asset-type-update.json

# Show fixed asset settings (number prefix, next number, start date, disposal accounts)
xero assets settings
```

Example `asset.json`:

```json
{
  "assetName": "Delivery Van",
  "assetNumber": "FA-0042",
  "assetTypeId": "00000000-0000-0000-0000-000000000001",
  "description": "Long wheelbase delivery van",
  "purchaseDate": "2026-01-15",
  "purchasePrice": 42000,
  "serialNumber": "VIN123456",
  "bookDepreciationSetting": {
    "effectiveFromDate": "2026-02-01",
    "depreciationMethod": "StraightLine",
    "averagingMethod": "ActualDays",
    "effectiveLifeYears": 5,
    "depreciationCalculationMethod": "Life",
    "residualValue": 2000
  }
}
```

- Assets are always created as drafts. Draft and registered assets can both be updated, but the API does not allow changing an asset's status, so register or dispose assets in Xero. An asset number is required and must be unique; `xero assets settings` shows the next available one.
- **Updating with flags** fetches the current record and changes only the fields you pass. **Updating with `--file`** sends the file as the complete record (it must include `assetId` / `assetTypeId`): Xero clears any field the file leaves out, so include every field you want to keep.
- Depreciation methods: `NoDepreciation`, `StraightLine`, `DiminishingValue100`, `DiminishingValue150`, `DiminishingValue200`, `FullDepreciation`. Averaging methods: `FullMonth`, `ActualDays`. Calculation methods: `Rate`, `Life`, `None`.
- Set either a depreciation rate or an effective life, not both. Rates are percentages (`25` = 25%).
- Which averaging methods Xero accepts depends on the organisation — the NZ demo company, for example, rejects `ActualDays`.
- The account ID flags take account GUIDs (the `ID` column of `xero accounts list`), not account codes.
- Other flags on `assets create` and `assets update`: `--description`, `--serial-number`, `--warranty-expiry-date`, `--cost-limit` and `--residual-value`. On update, `--asset-number`, `--asset-type-id`, `--purchase-date` and the depreciation flags work the same as on create.
- `--page-size` is capped at 200 by Xero. `--idempotency-key` is available on the create and update commands to make retries safe.
- The Assets API has no delete endpoints and settings are read-only.

### Currencies

```bash
xero currencies list
xero currencies list --json
```

### Tax Rates

```bash
xero tax-rates list
xero tax-rates list --json
```

### Tracking Categories & Options

```bash
# List tracking categories
xero tracking categories list
xero tracking categories list --include-archived

# Create a tracking category
xero tracking categories create --name "Department"

# Update a tracking category
xero tracking categories update --category-id 00000000-0000-0000-0000-000000000001 --name "Region"
xero tracking categories update --category-id 00000000-0000-0000-0000-000000000001 --status ARCHIVED

# Create tracking options
xero tracking options create --category-id 00000000-0000-0000-0000-000000000001 --names "Sales,Marketing,Engineering"

# Update tracking options
xero tracking options update --category-id 00000000-0000-0000-0000-000000000001 --file tracking-options.json
```

### Reports

```bash
# Trial balance
xero reports trial-balance
xero reports trial-balance --date 2025-12-31 --json
xero reports trial-balance --payments-only          # cash basis

# Profit and loss
xero reports profit-and-loss
xero reports profit-and-loss --from 2025-01-01 --to 2025-12-31
xero reports profit-and-loss --timeframe QUARTER --periods 4
xero reports profit-and-loss --payments-only        # cash basis
xero reports profit-and-loss --standard-layout      # ignore custom report layouts

# Balance sheet
xero reports balance-sheet
xero reports balance-sheet --date 2025-12-31
xero reports balance-sheet --timeframe MONTH --periods 12
xero reports balance-sheet --payments-only --standard-layout
xero reports balance-sheet --tracking-option-id-1 00000000-0000-0000-0000-000000000005 --tracking-option-id-2 00000000-0000-0000-0000-000000000006

# Aged receivables (requires contact ID)
xero reports aged-receivables --contact-id 00000000-0000-0000-0000-000000000001
xero reports aged-receivables --contact-id 00000000-0000-0000-0000-000000000001 --report-date 2025-12-31
xero reports aged-receivables --contact-id 00000000-0000-0000-0000-000000000001 --from-date 2025-01-01 --to-date 2025-12-31

# Aged payables (requires contact ID)
xero reports aged-payables --contact-id 00000000-0000-0000-0000-000000000001
xero reports aged-payables --contact-id 00000000-0000-0000-0000-000000000001 --report-date 2025-12-31
xero reports aged-payables --contact-id 00000000-0000-0000-0000-000000000001 --from-date 2025-01-01 --to-date 2025-12-31
```

## JSON File Input

Commands that create or update resources accept a `--file` flag with a JSON payload. All inputs are validated before being sent to the API. Validation errors are displayed with specific field-level messages.

```bash
xero invoices create --file invoice.json
```

## Output Formats

```bash
# Formatted table (default)
xero contacts list

# JSON (for piping to jq, scripts, etc.)
xero contacts list --json

# CSV (for spreadsheets)
xero contacts list --csv

# TOON (compact format, ~40% fewer tokens — ideal for LLM pipelines)
xero contacts list --toon
```

## Multiple Organisations

Use profiles to manage multiple Xero orgs:

```bash
xero profile add client-a --client-id ID_A
xero profile add client-b --client-id ID_B

xero login -p client-a
xero login -p client-b

xero contacts list --profile client-a
xero invoices list --profile client-b
```

## Development

```bash
# Run in dev mode (no build step)
npm run dev -- contacts list

# Build
npm run build

# Run tests
npm test
npm run test:watch
```
