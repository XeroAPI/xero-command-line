import {Flags} from '@oclif/core'
import {BaseCommand} from '../../base-command.js'
import {withPreservedAccountSettings} from '../../lib/accounts.js'
import {ACCOUNT_TYPES, BANK_ACCOUNT_TYPES, accountCreateSchema, formatZodError} from '../../lib/validators.js'
import type {Account} from 'xero-node'

export default class AccountsCreate extends BaseCommand {
  static override description = 'Create an account in Xero'

  static override examples = [
    '<%= config.bin %> accounts create --name "Travel Expenses" --code 420 --type EXPENSE',
    '<%= config.bin %> accounts create --name "Cheque Account" --type BANK --bank-account-number 12-1234-1234567-00',
    '<%= config.bin %> accounts create --file account.json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
    file: Flags.string({description: 'JSON file with account data'}),
    name: Flags.string({description: 'Account name (max 150 characters)'}),
    code: Flags.string({description: 'Account code, e.g. 200 or SALES (max 10 characters; optional for BANK accounts)'}),
    type: Flags.string({description: `Account type (${ACCOUNT_TYPES.join(', ')})`}),
    description: Flags.string({description: 'Account description (not valid for BANK accounts)'}),
    'tax-type': Flags.string({description: 'Tax type'}),
    'bank-account-number': Flags.string({
      description: 'Bank account number (required for BANK accounts; last 4 digits only for CREDITCARD)',
    }),
    'bank-account-type': Flags.string({
      description: 'Bank account type (BANK accounts only)',
      options: [...BANK_ACCOUNT_TYPES],
    }),
    'currency-code': Flags.string({description: 'Currency code, e.g. NZD (BANK accounts only)'}),
    'enable-payments-to-account': Flags.boolean({description: 'Enable payments to account', allowNo: true}),
    'show-in-expense-claims': Flags.boolean({description: 'Show in expense claims', allowNo: true}),
    'add-to-watchlist': Flags.boolean({description: 'Show on the Xero dashboard watchlist', allowNo: true}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AccountsCreate)

    let data: Record<string, unknown>
    if (flags.file) {
      data = this.readJsonFile(flags.file) as Record<string, unknown>
    } else {
      data = {
        name: flags.name,
        code: flags.code,
        type: flags.type,
        description: flags.description,
        taxType: flags['tax-type'],
        bankAccountNumber: flags['bank-account-number'],
        bankAccountType: flags['bank-account-type'],
        currencyCode: flags['currency-code'],
        enablePaymentsToAccount: flags['enable-payments-to-account'],
        showInExpenseClaims: flags['show-in-expense-claims'],
        addToWatchlist: flags['add-to-watchlist'],
      }
    }

    const parsed = accountCreateSchema.safeParse(data)
    if (!parsed.success) {
      this.error(`Validation errors:\n${formatZodError(parsed.error)}`)
    }

    const result = await this.xeroCall(flags, async (xero, tenantId) => {
      const {addToWatchlist, ...fields} = parsed.data
      const response = await xero.accountingApi.createAccount(tenantId, fields as unknown as Account)
      const created = response.body.accounts?.[0]

      // Xero ignores AddToWatchlist when creating (PUT); it only takes effect on an update (POST).
      if (addToWatchlist && created?.accountID) {
        const watchlistUpdate = await withPreservedAccountSettings(
          xero,
          tenantId,
          {accountID: created.accountID, addToWatchlist},
          created,
        )
        const updated = await xero.accountingApi.updateAccount(tenantId, created.accountID, {
          accounts: [watchlistUpdate],
        })
        return updated.body.accounts?.[0] ?? created
      }

      return created
    })

    if (flags.json) {
      this.log(JSON.stringify(result, null, 2))
    } else {
      const r = result as Record<string, unknown> | undefined
      this.log(`Account created: ${r?.name} (${r?.accountID})`)
    }
  }
}
