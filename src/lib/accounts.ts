import type {Account, XeroClient} from 'xero-node'

/**
 * Xero resets ShowInExpenseClaims and EnablePaymentsToAccount to false on any
 * account update that leaves them out, unlike every other field, which it
 * keeps. Carry the current values forward so a partial update does not
 * silently switch them off.
 *
 * Two cases are left untouched: archiving, because Xero rejects a status
 * change to ARCHIVED that is combined with other values, and bank accounts,
 * because Xero rejects these two settings on them outright.
 */
export async function withPreservedAccountSettings(
  xero: XeroClient,
  tenantId: string,
  account: Account,
  current?: Account,
): Promise<Account> {
  if (String(account.status) === 'ARCHIVED') return account
  if (account.showInExpenseClaims !== undefined && account.enablePaymentsToAccount !== undefined) return account

  const existing = current ?? (await xero.accountingApi.getAccount(tenantId, account.accountID as string)).body.accounts?.[0]

  if (String(existing?.type) === 'BANK') return account

  return {
    ...account,
    showInExpenseClaims: account.showInExpenseClaims ?? existing?.showInExpenseClaims,
    enablePaymentsToAccount: account.enablePaymentsToAccount ?? existing?.enablePaymentsToAccount,
  }
}
