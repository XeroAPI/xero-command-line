---
name: xero_command_line
description: Interact with the Xero accounting API using the `xero` CLI tool. Manage contacts, invoices, quotes, credit notes, payments, bank transactions, items, fixed assets, manual journals, tracking categories, currencies, tax rates, reports, organisation details, and attachments.
user-invocable: true
metadata:
  openclaw:
    requires:
      bins:
        - xero
      install: "npm install -g @xeroapi/xero-command-line"
    keywords:
      - accounting
      - xero
      - invoices
      - bookkeeping
      - finance
---

# xero CLI

You have access to the `xero` CLI — a command-line tool for the Xero accounting API using PKCE OAuth. Use it to read and write accounting data in the user's Xero organisation.

## Authentication & Setup

The CLI supports two authentication modes:

### Option A: Environment variable bypass (no browser required)

If all three of the following environment variables are set, the CLI uses them directly and skips the OAuth login flow entirely:

```bash
export XERO_ACCESS_TOKEN="<access_token>"
export XERO_REFRESH_TOKEN="<refresh_token>"
export XERO_TENANT_ID="<tenant_id>"
```

When these are set, **you do not need to run `xero login`** — just run commands directly. This is useful in CI/CD pipelines, agent environments, or anywhere a browser-based OAuth flow is impractical.

To find existing token values on this machine, check `~/.config/xero-command-line/tokens.json` (stored as plaintext). The `tenantId` field maps to `XERO_TENANT_ID`.

### Option B: Interactive OAuth login (standard)

**Note for Agent:** If env vars are not set and the user is not logged in, you must instruct them to run `xero login` in their terminal manually, as it requires a browser-based OAuth flow that you cannot complete.

```bash
# Check if logged in / check organization details
xero org details
```

## Global flags

Every API command supports these flags:

| Flag | Description |
|---|---|
| `-p, --profile <name>` | Use a specific named profile (defaults to the default profile) |
| `--client-id <id>` | Override the profile with an inline OAuth client ID |
| `--json` | Output raw JSON (useful for piping to `jq` or further processing) |
| `--csv` | Output as CSV |

Environment variables `XERO_PROFILE` and `XERO_CLIENT_ID` are also recognised.

## Auth & profiles

```bash
# Log in (opens browser for OAuth consent)
xero login
xero login -p my-profile

# Log out
xero logout

# Manage profiles (each profile maps to a Xero OAuth app / organisation)
xero profile add <name>                    # prompts for Client ID
xero profile add <name> --client-id <id>   # inline
xero profile list
xero profile set-default <name>
xero profile remove <name>
```

## Key workflow: find IDs first

Most create/update commands need Xero GUIDs. Always list first to find IDs:

```bash
xero contacts list --search "Acme"    # find a contact ID
xero accounts list                    # find account codes
xero invoices list                    # find invoice IDs
xero items list                       # find item codes
xero assets types list                # find asset type IDs
```

## JSON file input

Any create or update command accepts `--file <path.json>` instead of inline flags. Use this for multi-line-item resources. All inputs are validated before being sent to the API.

```bash
xero invoices create --file invoice.json
xero contacts update --file contact-update.json
```

## Commands

### Contacts

```bash
xero contacts list
xero contacts list --search "Acme" --page 2
xero contacts create --name "Acme Corp" --email acme@example.com --phone "+1234567890"
xero contacts create --file contact.json
xero contacts update --contact-id <ID> --name "Acme Corporation" --email new@acme.com
xero contacts update --file contact-update.json
```

### Contact Groups

```bash
xero contact-groups list
xero contact-groups list --group-id <ID>
```

### Accounts

```bash
xero accounts list
xero accounts list --json

xero accounts create --name "Travel Expenses" --code 420 --type EXPENSE
xero accounts create --name "Cheque Account" --type BANK --bank-account-number 12-1234-1234567-00
xero accounts create --file account.json

xero accounts update --account-id <ID> --name "Sales account" --tax-type OUTPUT2
xero accounts update --account-id <ID> --status ARCHIVED     # archive: must be on its own
xero accounts update --file account-update.json              # file must contain accountID
```

- Create needs `--name`, `--type` and `--code` (max 10 characters). `BANK` accounts need `--bank-account-number` instead; the code is optional for them.
- Types: `BANK`, `CURRENT`, `CURRLIAB`, `DEPRECIATN`, `DIRECTCOSTS`, `EQUITY`, `EXPENSE`, `FIXED`, `INVENTORY`, `LIABILITY`, `NONCURRENT`, `OTHERINCOME`, `OVERHEADS`, `PREPAYMENT`, `REVENUE`, `SALES`, `TERMLIAB`, `PAYG`.
- Optional flags: `--description`, `--tax-type` (see `xero tax-rates list`), `--enable-payments-to-account`, `--show-in-expense-claims`, `--add-to-watchlist`; for `BANK` accounts only, `--bank-account-type` (`BANK` or `CREDITCARD`, create only; a credit card's number is its last 4 digits) and `--currency-code`.
- Update changes only the fields passed. `--type` can change an account's type if its tax type is valid for the new type (add `--tax-type` if not; changing to `BANK` is not allowed). `--currency-code` must be a currency the org has enabled (`xero currencies list`), and Xero does not apply a currency change to an existing account — the CLI prints a warning when that happens. `--status ARCHIVED` cannot be combined with any other change — archive in a separate command.
- JSON file fields are camelCase: `name`, `code`, `type`, `description`, `taxType`, `bankAccountNumber`, `bankAccountType`, `currencyCode`, `enablePaymentsToAccount`, `showInExpenseClaims`, `addToWatchlist` (plus `accountID` and `status` for updates).
- One account per command; PayPal accounts cannot be created through the API. There is no delete command — archive instead.

### Invoices

```bash
xero invoices list
xero invoices list --contact-id <ID>
xero invoices list --invoice-number INV-0001
xero invoices list --page 2

# Single line item inline
xero invoices create --contact-id <ID> --type ACCREC \
  --description "Consulting" --quantity 10 --unit-amount 150 \
  --account-code 200 --tax-type OUTPUT2

# Multiple line items via JSON file
xero invoices create --file invoice.json

# Update a draft invoice
xero invoices update --invoice-id <ID> --reference "Updated ref"
xero invoices update --file invoice-update.json
```

Invoice types: `ACCREC` (sales/receivable), `ACCPAY` (purchase/payable).

Example invoice.json:
```json
{
  "contactId": "<CONTACT_ID>",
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
    }
  ]
}
```

### Quotes

```bash
xero quotes list
xero quotes list --contact-id <ID>
xero quotes list --quote-number QU-0001

xero quotes create --contact-id <ID> --title "Project Quote" \
  --date 2025-12-30 --description "Web design" --quantity 1 --unit-amount 5000 \
  --account-code 200 --tax-type OUTPUT2
xero quotes create --file quote.json

xero quotes update --file quote-update.json
```

> **Note:** Xero's API requires `contact` and `date` on quote updates even though the CLI allows them to be omitted. If you get a validation error, ensure your update payload includes both fields.

### Credit Notes

```bash
xero credit-notes list
xero credit-notes list --contact-id <ID> --page 2

xero credit-notes create --contact-id <ID> \
  --description "Refund" --quantity 1 --unit-amount 100 \
  --account-code 200 --tax-type OUTPUT2
xero credit-notes create --file credit-note.json

xero credit-notes update --file credit-note-update.json
```

### Manual Journals

Manual journals require at least two journal lines (debit + credit). Always use `--file`.

```bash
xero manual-journals list
xero manual-journals list --manual-journal-id <ID>
xero manual-journals list --modified-after 2025-01-01

xero manual-journals create --file journal.json
xero manual-journals update --file journal-update.json
```

Example journal.json:
```json
{
  "narration": "Reclassify office supplies",
  "manualJournalLines": [
    { "accountCode": "200", "lineAmount": 100, "description": "Debit" },
    { "accountCode": "400", "lineAmount": -100, "description": "Credit" }
  ]
}
```

### Bank Transactions

```bash
xero bank-transactions list
xero bank-transactions list --bank-account-id <ID>

xero bank-transactions create --type SPEND --bank-account-id <BANK_ID> \
  --contact-id <CONTACT_ID> --description "Office supplies" \
  --quantity 1 --unit-amount 50 --account-code 429 --tax-type INPUT2
xero bank-transactions create --file bank-transaction.json

xero bank-transactions update --file bank-transaction-update.json
```

Transaction types: `RECEIVE` (money in), `SPEND` (money out).

### Attachments

Files can be attached to invoices, credit notes, bank transactions, quotes, contacts, accounts, and manual journals. Each supports `upload`, `list`, and `download`. The Xero API does not support deleting attachments.

Supported file types: `.pdf`, `.png`, `.jpg`/`.jpeg`, `.gif`, `.webp`, `.xml`, `.csv`, `.txt`. Maximum 25MB per file, up to 10 attachments per resource.

```bash
# Upload
xero invoices attachments upload --invoice-id <ID> --file <path>
xero invoices attachments upload --invoice-id <ID> --file <path> --include-online
xero credit-notes attachments upload --credit-note-id <ID> --file <path> --include-online
xero bank-transactions attachments upload --bank-transaction-id <ID> --file <path>
xero quotes attachments upload --quote-id <ID> --file <path>
xero contacts attachments upload --contact-id <ID> --file <path>
xero accounts attachments upload --account-id <ID> --file <path>
xero manual-journals attachments upload --manual-journal-id <ID> --file <path>

# List (shows attachmentID, fileName, mimeType, size, URL)
xero invoices attachments list --invoice-id <ID>
xero credit-notes attachments list --credit-note-id <ID>
xero bank-transactions attachments list --bank-transaction-id <ID>
xero quotes attachments list --quote-id <ID>
xero contacts attachments list --contact-id <ID>
xero accounts attachments list --account-id <ID>
xero manual-journals attachments list --manual-journal-id <ID>

# Download (--output defaults to current directory; accepts a file path or directory)
xero invoices attachments download --invoice-id <ID> --attachment-id <ID>
xero invoices attachments download --invoice-id <ID> --attachment-id <ID> --output ./downloads/
xero credit-notes attachments download --credit-note-id <ID> --attachment-id <ID>
xero bank-transactions attachments download --bank-transaction-id <ID> --attachment-id <ID>
xero quotes attachments download --quote-id <ID> --attachment-id <ID>
xero contacts attachments download --contact-id <ID> --attachment-id <ID>
xero accounts attachments download --account-id <ID> --attachment-id <ID>
xero manual-journals attachments download --manual-journal-id <ID> --attachment-id <ID>
```

`--include-online` (invoices and credit notes only) makes the attachment visible to the end customer in their online invoice/credit note view.

### Payments

```bash
xero payments list
xero payments list --invoice-id <ID>
xero payments list --invoice-number INV-0001
xero payments list --reference "Payment ref"

xero payments create --invoice-id <ID> --account-id <ACCOUNT_ID> --amount 500
xero payments create --file payment.json
```

### Items

```bash
xero items list
xero items list --page 2

xero items create --code WIDGET --name "Widget" --sale-price 29.99
xero items create --file item.json

xero items update --item-id <ID> --code WIDGET --name "Updated Widget"
xero items update --file item-update.json
```

### Fixed Assets

Requires the `assets` scope (`assets.read` is enough for list/get/settings). A 401 here means the user logged in before the scope was requested — ask them to run `xero login` again.

```bash
xero assets list                                  # REGISTERED assets (default)
xero assets list --status DRAFT                   # DRAFT | REGISTERED | DISPOSED, one at a time
xero assets list --status DISPOSED --order-by DisposalDate --sort-direction desc
xero assets list --filter-by "laptop" --page 2 --page-size 50   # page size max 200

xero assets get --asset-id <ID>                   # full detail incl. depreciation settings
xero assets settings                              # number prefix, next asset number, start date

xero assets create --name "MacBook Pro" --asset-number FA-0041
xero assets create --name "Van" --asset-number FA-0042 --asset-type-id <TYPE_ID> \
  --purchase-date 2026-01-15 --purchase-price 42000 \
  --depreciation-method StraightLine --averaging-method ActualDays \
  --effective-life-years 5 --depreciation-calculation-method Life \
  --depreciation-start-date 2026-02-01
xero assets create --file asset.json

xero assets update --asset-id <ID> --name "Van (2026)" --purchase-price 41500
xero assets update --file asset-update.json       # file must contain assetId

xero assets types list                            # find asset type IDs
xero assets types create --name "Computer Equipment" \
  --fixed-asset-account-id <ACCOUNT_ID> --depreciation-expense-account-id <ACCOUNT_ID> \
  --accumulated-depreciation-account-id <ACCOUNT_ID> \
  --depreciation-method StraightLine --averaging-method ActualDays \
  --depreciation-rate 25 --depreciation-calculation-method Rate
xero assets types update --asset-type-id <TYPE_ID> --depreciation-rate 40
xero assets types update --file asset-type-update.json   # file must contain assetTypeId
```

- `assets create` always makes a **draft**; `assets update` works on draft and registered assets but cannot change the status. `--asset-number` is required and must be unique — run `xero assets settings` for the next available number. Other flags on create/update: `--description`, `--serial-number`, `--warranty-expiry-date`, `--cost-limit`, `--residual-value`, `--idempotency-key`.
- **Prefer inline flags for updates**: the CLI fetches the current record and changes only the fields passed. With `--file` the file is sent as the complete record, and Xero clears anything left out — start from `xero assets get --asset-id <ID> --json` output if a file is needed.
- JSON file fields use the API names: `assetName` (required), `assetNumber`, `assetTypeId`, `description`, `purchaseDate`, `purchasePrice`, `assetStatus`, `serialNumber`, `warrantyExpiryDate`, `bookDepreciationSetting` (`effectiveFromDate`, `depreciationMethod`, `averagingMethod`, `depreciationRate`, `effectiveLifeYears`, `depreciationCalculationMethod`, `costLimit`, `residualValue`), `bookDepreciationDetail`. Dates are `YYYY-MM-DD`.
- Depreciation methods: `NoDepreciation`, `StraightLine`, `DiminishingValue100`, `DiminishingValue150`, `DiminishingValue200`, `FullDepreciation`. Averaging: `FullMonth`, `ActualDays`. Calculation method: `Rate`, `Life`, `None`. Give a rate **or** an effective life, never both; rates are percentages (`25` = 25%). Accepted averaging methods depend on the org (the NZ demo company rejects `ActualDays`) — check `xero assets types list` to see what the org already uses.
- Asset types need account **GUIDs** (the ID column of `xero accounts list`), not account codes, and always need all three accounts plus depreciation settings.
- The API cannot register, dispose or delete assets, or delete asset types, and settings are read-only — those are done in Xero itself.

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
xero tracking categories list
xero tracking categories list --include-archived

xero tracking categories create --name "Department"
xero tracking categories update --category-id <ID> --name "Region"
xero tracking categories update --category-id <ID> --status ARCHIVED

xero tracking options create --category-id <ID> --names "Sales,Marketing,Engineering"
xero tracking options update --category-id <ID> --file tracking-options.json
```

### Organisation

```bash
xero org details
xero org details --json
```

### Reports

```bash
# Trial balance
xero reports trial-balance
xero reports trial-balance --date 2025-12-31

# Profit and loss
xero reports profit-and-loss
xero reports profit-and-loss --from 2025-01-01 --to 2025-12-31
xero reports profit-and-loss --timeframe QUARTER --periods 4

# Balance sheet
xero reports balance-sheet
xero reports balance-sheet --date 2025-12-31
xero reports balance-sheet --timeframe MONTH --periods 12

# Aged receivables (requires contact ID)
xero reports aged-receivables --contact-id <ID>
xero reports aged-receivables --contact-id <ID> --report-date 2025-12-31

# Aged payables (requires contact ID)
xero reports aged-payables --contact-id <ID>
xero reports aged-payables --contact-id <ID> --from-date 2025-01-01 --to-date 2025-12-31
```

## Tips

- Use `--json` and pipe to `jq` when you need to extract specific fields programmatically.
- Only draft invoices, quotes, and credit notes can be updated.
- For multi-line-item creates, always use `--file` with a JSON payload.
- Tax types vary by region. Run `xero tax-rates list` to see what's available.
- Account codes are needed for line items. Run `xero accounts list` to find them.
- To attach a file: `xero <topic> attachments upload --<resource>-id <ID> --file <path>`. Run `list` first to get the resource ID, then `attachments list` to get attachment IDs for download.
- If `XERO_ACCESS_TOKEN`, `XERO_REFRESH_TOKEN`, and `XERO_TENANT_ID` are all set, the CLI bypasses OAuth entirely — no `xero login` needed.
