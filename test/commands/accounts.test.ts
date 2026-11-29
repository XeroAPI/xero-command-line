import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Config} from '@oclif/core'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {BaseCommand} from '../../src/base-command.js'
import AccountsCreate from '../../src/commands/accounts/create.js'
import AccountsUpdate from '../../src/commands/accounts/update.js'

const temporaryDirectories: string[] = []
const commandConfig = {
  bin: 'xero',
  runHook: async () => ({successes: [], failures: []}),
} as unknown as Config

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(temporaryDirectories.splice(0).map(path => rm(path, {recursive: true, force: true})))
})

function mockXeroCall(accountingApi: Record<string, unknown>): void {
  const prototype = BaseCommand.prototype as unknown as {
    xeroCall: (
      flags: Record<string, unknown>,
      operation: (xero: {accountingApi: Record<string, unknown>}, tenantId: string) => Promise<unknown>,
    ) => Promise<unknown>
  }

  vi.spyOn(prototype, 'xeroCall').mockImplementation(async (_flags, operation) => {
    return operation({accountingApi}, 'tenant-1')
  })
}

function captureLog(command: {prototype: {log: unknown}}) {
  return vi.spyOn(command.prototype as {log: (message?: string) => void}, 'log').mockImplementation(() => {})
}

async function writeJson(data: unknown): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'xero-command-line-accounts-'))
  temporaryDirectories.push(directory)
  const path = join(directory, 'input.json')
  await writeFile(path, JSON.stringify(data))
  return path
}

const accountResponse = (account: Record<string, unknown>) => ({body: {accounts: [account]}})

describe('accounts create', () => {
  it('creates a standard account from inline flags', async () => {
    const createAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-1', name: 'Travel'}))
    const updateAccount = vi.fn()
    mockXeroCall({createAccount, updateAccount})
    const log = captureLog(AccountsCreate)

    await new AccountsCreate([
      '--name', 'Travel', '--code', '420', '--type', 'EXPENSE', '--description', 'Trips',
      '--tax-type', 'INPUT2', '--show-in-expense-claims', '--no-enable-payments-to-account',
    ], commandConfig).run()

    expect(createAccount).toHaveBeenCalledWith('tenant-1', {
      name: 'Travel',
      code: '420',
      type: 'EXPENSE',
      description: 'Trips',
      taxType: 'INPUT2',
      showInExpenseClaims: true,
      enablePaymentsToAccount: false,
    })
    expect(updateAccount).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith('Account created: Travel (acc-1)')
  })

  it('creates a bank account without a code', async () => {
    const createAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-2', name: 'Cheque Account'}))
    mockXeroCall({createAccount})
    captureLog(AccountsCreate)

    await new AccountsCreate([
      '--name', 'Cheque Account', '--type', 'BANK', '--bank-account-number', '121-121-1234567',
      '--bank-account-type', 'BANK', '--currency-code', 'NZD',
    ], commandConfig).run()

    expect(createAccount).toHaveBeenCalledWith('tenant-1', {
      name: 'Cheque Account',
      type: 'BANK',
      bankAccountNumber: '121-121-1234567',
      bankAccountType: 'BANK',
      currencyCode: 'NZD',
    })
  })

  it('keeps bank fields from a JSON file', async () => {
    const account = {name: 'Card', type: 'BANK', bankAccountNumber: '4111', bankAccountType: 'CREDITCARD'}
    const createAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-3', ...account}))
    mockXeroCall({createAccount})
    const log = captureLog(AccountsCreate)

    await new AccountsCreate(['--file', await writeJson(account), '--json'], commandConfig).run()

    expect(createAccount).toHaveBeenCalledWith('tenant-1', account)
    expect(JSON.parse(String(log.mock.calls[0][0]))).toEqual({accountID: 'acc-3', ...account})
  })

  it('adds the account to the watchlist with a follow-up update, since Xero ignores it on create', async () => {
    const createAccount = vi.fn().mockResolvedValue(
      accountResponse({accountID: 'acc-1', name: 'Travel', showInExpenseClaims: true, enablePaymentsToAccount: false}),
    )
    const updateAccount = vi
      .fn()
      .mockResolvedValue(accountResponse({accountID: 'acc-1', name: 'Travel', addToWatchlist: true}))
    const getAccount = vi.fn()
    mockXeroCall({createAccount, updateAccount, getAccount})
    const log = captureLog(AccountsCreate)

    await new AccountsCreate([
      '--name', 'Travel', '--code', '420', '--type', 'EXPENSE', '--show-in-expense-claims', '--add-to-watchlist',
      '--json',
    ], commandConfig).run()

    expect(createAccount).toHaveBeenCalledWith('tenant-1', {
      name: 'Travel',
      code: '420',
      type: 'EXPENSE',
      showInExpenseClaims: true,
    })
    // The follow-up repeats the settings Xero would otherwise reset to false.
    expect(updateAccount).toHaveBeenCalledWith('tenant-1', 'acc-1', {
      accounts: [{accountID: 'acc-1', addToWatchlist: true, showInExpenseClaims: true, enablePaymentsToAccount: false}],
    })
    expect(getAccount).not.toHaveBeenCalled()
    expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({addToWatchlist: true})
  })

  it.each([
    ['a missing code on a non-bank account', ['--name', 'Travel', '--type', 'EXPENSE'], /code: Code is required/],
    [
      'a bank account without a bank account number',
      ['--name', 'Cheque', '--type', 'BANK'],
      /bankAccountNumber: Bank account number is required for BANK accounts/,
    ],
    [
      'bank fields on a non-bank account',
      ['--name', 'Travel', '--code', '420', '--type', 'EXPENSE', '--currency-code', 'NZD'],
      /currencyCode: Only valid for BANK accounts/,
    ],
    ['a code over 10 characters', ['--name', 'Travel', '--code', '12345678901', '--type', 'EXPENSE'], /10 characters/],
    ['an unknown type', ['--name', 'Travel', '--code', '420', '--type', 'COSTS'], /Type must be one of/],
    [
      'creating a PayPal account, which Xero does not support',
      ['--name', 'PP', '--type', 'BANK', '--bank-account-number', '1', '--bank-account-type', 'PAYPAL'],
      /bank-account-type/,
    ],
  ])('rejects %s without calling Xero', async (_case, argv, message) => {
    const createAccount = vi.fn()
    mockXeroCall({createAccount})

    await expect(new AccountsCreate(argv, commandConfig).run()).rejects.toThrow(message)
    expect(createAccount).not.toHaveBeenCalled()
  })
})

describe('accounts update', () => {
  it('changes the fields passed and carries forward the settings Xero would otherwise reset', async () => {
    const updateAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-1', name: 'Sales account'}))
    const getAccount = vi.fn().mockResolvedValue(
      accountResponse({accountID: 'acc-1', name: 'Sales', showInExpenseClaims: true, enablePaymentsToAccount: true}),
    )
    mockXeroCall({updateAccount, getAccount})
    const log = captureLog(AccountsUpdate)

    await new AccountsUpdate([
      '--account-id', 'acc-1', '--name', 'Sales account', '--type', 'REVENUE', '--bank-account-number', '999',
      '--currency-code', 'AUD', '--add-to-watchlist',
    ], commandConfig).run()

    const [tenantId, accountId, payload] = updateAccount.mock.calls[0]
    expect([tenantId, accountId]).toEqual(['tenant-1', 'acc-1'])
    expect(JSON.parse(JSON.stringify(payload))).toEqual({
      accounts: [{
        accountID: 'acc-1',
        name: 'Sales account',
        type: 'REVENUE',
        bankAccountNumber: '999',
        currencyCode: 'AUD',
        addToWatchlist: true,
        showInExpenseClaims: true,
        enablePaymentsToAccount: true,
      }],
    })
    expect(getAccount).toHaveBeenCalledWith('tenant-1', 'acc-1')
    expect(log).toHaveBeenCalledWith('Account updated: Sales account (acc-1)')
  })

  it('lets an explicit flag override the current setting', async () => {
    const updateAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-1', name: 'Sales'}))
    const getAccount = vi.fn().mockResolvedValue(
      accountResponse({accountID: 'acc-1', showInExpenseClaims: true, enablePaymentsToAccount: true}),
    )
    mockXeroCall({updateAccount, getAccount})
    captureLog(AccountsUpdate)

    await new AccountsUpdate(['--account-id', 'acc-1', '--no-show-in-expense-claims'], commandConfig).run()

    expect(JSON.parse(JSON.stringify(updateAccount.mock.calls[0][2]))).toEqual({
      accounts: [{accountID: 'acc-1', showInExpenseClaims: false, enablePaymentsToAccount: true}],
    })
  })

  it('does not look up the account when both settings are given', async () => {
    const updateAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-1', name: 'Sales'}))
    const getAccount = vi.fn()
    mockXeroCall({updateAccount, getAccount})
    captureLog(AccountsUpdate)

    await new AccountsUpdate([
      '--account-id', 'acc-1', '--show-in-expense-claims', '--no-enable-payments-to-account',
    ], commandConfig).run()

    expect(getAccount).not.toHaveBeenCalled()
  })

  it.each([
    ['is still in the old currency', {accountID: 'acc-1', type: 'BANK', currencyCode: 'NZD'}, /still in NZD/],
    ['has no currency', {accountID: 'acc-1', type: 'EXPENSE'}, /only BANK accounts do/],
  ])('warns when Xero reports success but the account %s', async (_case, returned, message) => {
    mockXeroCall({
      updateAccount: vi.fn().mockResolvedValue(accountResponse(returned)),
      getAccount: vi.fn().mockResolvedValue(accountResponse(returned)),
    })
    captureLog(AccountsUpdate)
    const warn = vi.spyOn(AccountsUpdate.prototype, 'warn').mockImplementation(input => input)

    await new AccountsUpdate(['--account-id', 'acc-1', '--currency-code', 'AUD'], commandConfig).run()

    expect(warn).toHaveBeenCalledWith(expect.stringMatching(message))
  })

  it('does not warn when the currency was applied', async () => {
    const returned = {accountID: 'acc-1', type: 'BANK', currencyCode: 'AUD'}
    mockXeroCall({
      updateAccount: vi.fn().mockResolvedValue(accountResponse(returned)),
      getAccount: vi.fn().mockResolvedValue(accountResponse(returned)),
    })
    captureLog(AccountsUpdate)
    const warn = vi.spyOn(AccountsUpdate.prototype, 'warn').mockImplementation(input => input)

    await new AccountsUpdate(['--account-id', 'acc-1', '--currency-code', 'AUD'], commandConfig).run()

    expect(warn).not.toHaveBeenCalled()
  })

  it('does not send the settings for a bank account, which Xero rejects', async () => {
    const updateAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-1', name: 'Cheque'}))
    const getAccount = vi.fn().mockResolvedValue(
      accountResponse({accountID: 'acc-1', type: 'BANK', showInExpenseClaims: false, enablePaymentsToAccount: false}),
    )
    mockXeroCall({updateAccount, getAccount})
    captureLog(AccountsUpdate)

    await new AccountsUpdate(['--account-id', 'acc-1', '--bank-account-number', '999'], commandConfig).run()

    expect(JSON.parse(JSON.stringify(updateAccount.mock.calls[0][2]))).toEqual({
      accounts: [{accountID: 'acc-1', bankAccountNumber: '999'}],
    })
  })

  it('carries the settings forward for a JSON file update too', async () => {
    const updateAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-1', name: 'Renamed'}))
    const getAccount = vi.fn().mockResolvedValue(
      accountResponse({accountID: 'acc-1', showInExpenseClaims: true, enablePaymentsToAccount: false}),
    )
    mockXeroCall({updateAccount, getAccount})
    captureLog(AccountsUpdate)

    await new AccountsUpdate([
      '--file', await writeJson({accountID: 'acc-1', name: 'Renamed'}),
    ], commandConfig).run()

    expect(updateAccount.mock.calls[0][2]).toEqual({
      accounts: [{accountID: 'acc-1', name: 'Renamed', showInExpenseClaims: true, enablePaymentsToAccount: false}],
    })
  })

  it('archives an account on its own, adding nothing to the request', async () => {
    const updateAccount = vi.fn().mockResolvedValue(accountResponse({accountID: 'acc-1', name: 'Sales'}))
    const getAccount = vi.fn()
    mockXeroCall({updateAccount, getAccount})
    captureLog(AccountsUpdate)

    await new AccountsUpdate(['--account-id', 'acc-1', '--status', 'ARCHIVED'], commandConfig).run()

    expect(JSON.parse(JSON.stringify(updateAccount.mock.calls[0][2]))).toEqual({
      accounts: [{accountID: 'acc-1', status: 'ARCHIVED'}],
    })
    expect(getAccount).not.toHaveBeenCalled()
  })

  it.each([
    [
      'archiving together with other changes',
      ['--account-id', 'acc-1', '--status', 'ARCHIVED', '--name', 'Old'],
      /cannot be archived in the same update/,
    ],
    ['no fields to change', ['--account-id', 'acc-1'], /Nothing to update/],
    ['no account ID', ['--name', 'Sales'], /accountId/],
    ['an unknown status', ['--account-id', 'acc-1', '--status', 'DELETED'], /--status/],
  ])('rejects %s without calling Xero', async (_case, argv, message) => {
    const updateAccount = vi.fn()
    mockXeroCall({updateAccount})

    await expect(new AccountsUpdate(argv, commandConfig).run()).rejects.toThrow(message)
    expect(updateAccount).not.toHaveBeenCalled()
  })
})
