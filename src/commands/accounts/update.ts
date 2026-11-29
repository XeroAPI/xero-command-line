import {Flags} from '@oclif/core'
import {BaseCommand} from '../../base-command.js'
import {withPreservedAccountSettings} from '../../lib/accounts.js'
import {ACCOUNT_STATUSES, ACCOUNT_TYPES, accountUpdateSchema, accountFileUpdateSchema, formatZodError} from '../../lib/validators.js'
import type {Account} from 'xero-node'

export default class AccountsUpdate extends BaseCommand {
  static override description = `Update or archive an account in Xero

Only the fields you pass are changed. Archiving (--status ARCHIVED) must be done on its own, not combined with other changes.`

  static override examples = [
    '<%= config.bin %> accounts update --account-id abc-123 --name "New Name"',
    '<%= config.bin %> accounts update --account-id abc-123 --status ARCHIVED',
    '<%= config.bin %> accounts update --file account-update.json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
    file: Flags.string({description: 'JSON file with account update data'}),
    'account-id': Flags.string({description: 'Account ID'}),
    name: Flags.string({description: 'Account name (max 150 characters)'}),
    code: Flags.string({description: 'Account code (max 10 characters)'}),
    type: Flags.string({description: `Account type (${ACCOUNT_TYPES.join(', ')})`}),
    description: Flags.string({description: 'Account description (not valid for BANK accounts)'}),
    status: Flags.string({
      description: 'Account status; ARCHIVED cannot be combined with other changes',
      options: [...ACCOUNT_STATUSES],
    }),
    'tax-type': Flags.string({description: 'Tax type'}),
    'bank-account-number': Flags.string({description: 'Bank account number (BANK accounts only)'}),
    'currency-code': Flags.string({
      description: 'Currency code, e.g. NZD (BANK accounts only; Xero may not apply a change to an existing account)',
    }),
    'enable-payments-to-account': Flags.boolean({description: 'Enable payments to account', allowNo: true}),
    'show-in-expense-claims': Flags.boolean({description: 'Show in expense claims', allowNo: true}),
    'add-to-watchlist': Flags.boolean({description: 'Show on the Xero dashboard watchlist', allowNo: true}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AccountsUpdate)

    if (flags.file) {
      const fileData = this.readJsonFile(flags.file) as Record<string, unknown>
      const parsed = accountFileUpdateSchema.safeParse(fileData)
      if (!parsed.success) {
        this.error(`Validation errors:\n${formatZodError(parsed.error)}`)
      }

      const accountID = parsed.data.accountID

      const result = await this.xeroCall(flags, async (xero, tenantId) => {
        const account = await withPreservedAccountSettings(xero, tenantId, fileData as Account)
        const response = await xero.accountingApi.updateAccount(tenantId, accountID, {accounts: [account]})
        return response.body.accounts?.[0]
      })

      if (flags.json) {
        this.log(JSON.stringify(result, null, 2))
      } else {
        const r = result as Record<string, unknown> | undefined
        this.log(`Account updated: ${r?.name} (${r?.accountID})`)
      }
    } else {
      const data = {
        accountId: flags['account-id'],
        name: flags.name,
        code: flags.code,
        type: flags.type,
        description: flags.description,
        status: flags.status,
        taxType: flags['tax-type'],
        bankAccountNumber: flags['bank-account-number'],
        currencyCode: flags['currency-code'],
        enablePaymentsToAccount: flags['enable-payments-to-account'],
        showInExpenseClaims: flags['show-in-expense-claims'],
        addToWatchlist: flags['add-to-watchlist'],
      }

      const {accountId: _accountId, ...changes} = data
      if (Object.values(changes).every(value => value === undefined)) {
        this.error('Nothing to update — pass at least one field to change')
      }

      const parsed = accountUpdateSchema.safeParse(data)
      if (!parsed.success) {
        this.error(`Validation errors:\n${formatZodError(parsed.error)}`)
      }

      const result = await this.xeroCall(flags, async (xero, tenantId) => {
        const account: Account = {
          accountID: parsed.data.accountId,
          name: parsed.data.name,
          code: parsed.data.code,
          type: parsed.data.type as unknown as Account['type'],
          description: parsed.data.description,
          status: parsed.data.status as Account['status'],
          taxType: parsed.data.taxType,
          bankAccountNumber: parsed.data.bankAccountNumber,
          currencyCode: parsed.data.currencyCode as unknown as Account['currencyCode'],
          enablePaymentsToAccount: parsed.data.enablePaymentsToAccount,
          showInExpenseClaims: parsed.data.showInExpenseClaims,
          addToWatchlist: parsed.data.addToWatchlist,
        }
        const response = await xero.accountingApi.updateAccount(tenantId, parsed.data.accountId, {
          accounts: [await withPreservedAccountSettings(xero, tenantId, account)],
        })
        return response.body.accounts?.[0]
      })

      // Xero accepts a currency change it does not apply, and still reports success.
      const currentCurrency = result?.currencyCode ? String(result.currencyCode) : undefined
      if (parsed.data.currencyCode && currentCurrency !== parsed.data.currencyCode) {
        this.warn(
          `Xero did not change the currency to ${parsed.data.currencyCode}: the account ` +
            (currentCurrency ? `is still in ${currentCurrency}.` : 'has no currency (only BANK accounts do).'),
        )
      }

      if (flags.json) {
        this.log(JSON.stringify(result, null, 2))
      } else {
        const r = result as Record<string, unknown> | undefined
        this.log(`Account updated: ${r?.name} (${r?.accountID})`)
      }
    }
  }
}
