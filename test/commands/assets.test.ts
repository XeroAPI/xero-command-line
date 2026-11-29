import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Config} from '@oclif/core'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {BaseCommand} from '../../src/base-command.js'
import AssetsCreate from '../../src/commands/assets/create.js'
import AssetsGet from '../../src/commands/assets/get.js'
import AssetsList from '../../src/commands/assets/list.js'
import AssetsSettings from '../../src/commands/assets/settings.js'
import AssetsTypesCreate from '../../src/commands/assets/types/create.js'
import AssetsTypesList from '../../src/commands/assets/types/list.js'
import AssetsTypesUpdate from '../../src/commands/assets/types/update.js'
import AssetsUpdate from '../../src/commands/assets/update.js'
import {mergeForUpdate} from '../../src/lib/assets.js'
import {sanitizeApiError} from '../../src/lib/xero-client.js'

const BASE = 'https://api.xero.com/assets.xro/1.0'
const temporaryDirectories: string[] = []
const commandConfig = {
  bin: 'xero',
  runHook: async () => ({successes: [], failures: []}),
} as unknown as Config

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await Promise.all(temporaryDirectories.splice(0).map(path => rm(path, {recursive: true, force: true})))
})

type XeroCall = (
  flags: Record<string, unknown>,
  operation: (xero: unknown, tenantId: string) => Promise<unknown>,
) => Promise<unknown>

function xeroCallSpy() {
  return vi.spyOn(BaseCommand.prototype as unknown as {xeroCall: XeroCall}, 'xeroCall')
}

interface StubResponse {
  status?: number
  body?: unknown
  headers?: Record<string, string>
}

/** Stubs the Assets API: each call to fetch returns the next response in order. */
function mockAssetsApi(...responses: StubResponse[]) {
  const fetchMock = vi.fn()
  for (const {status = 200, body, headers} of responses) {
    fetchMock.mockResolvedValueOnce(
      new Response(body === undefined ? null : JSON.stringify(body), {status, headers}),
    )
  }
  vi.stubGlobal('fetch', fetchMock)
  xeroCallSpy().mockImplementation(async (_flags, operation) =>
    operation({readTokenSet: () => ({access_token: 'token-1'})}, 'tenant-1'),
  )
  return fetchMock
}

function request(fetchMock: ReturnType<typeof vi.fn>, index = 0) {
  const [url, init] = fetchMock.mock.calls[index] as [URL, RequestInit]
  return {
    url: url.toString(),
    method: init.method,
    headers: init.headers as Record<string, string>,
    body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
  }
}

function captureLog(command: {prototype: {log: unknown}}) {
  return vi.spyOn(command.prototype as {log: (message?: string) => void}, 'log').mockImplementation(() => {})
}

async function writeJson(data: unknown): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'xero-command-line-assets-'))
  temporaryDirectories.push(directory)
  const path = join(directory, 'input.json')
  await writeFile(path, JSON.stringify(data))
  return path
}

describe('assets list', () => {
  it('defaults to registered assets on page 1 and authenticates the request', async () => {
    const fetchMock = mockAssetsApi({body: {items: []}})
    captureLog(AssetsList)

    await new AssetsList([], commandConfig).run()

    const sent = request(fetchMock)
    expect(sent.url).toBe(`${BASE}/Assets?status=REGISTERED&page=1`)
    expect(sent.method).toBe('GET')
    expect(sent.headers).toMatchObject({authorization: 'Bearer token-1', 'xero-tenant-id': 'tenant-1'})
    expect(sent.headers['user-agent']).toMatch(/^xero-command-line-/)
  })

  it('passes paging, sorting and filter options through and prints the items', async () => {
    const items = [{assetId: 'asset-1', assetName: 'Van', assetStatus: 'Disposed', description: 'Delivery van'}]
    const fetchMock = mockAssetsApi({body: {pagination: {page: 2}, items}})
    const log = captureLog(AssetsList)

    await new AssetsList([
      '--status', 'DISPOSED', '--page', '2', '--page-size', '50',
      '--order-by', 'DisposalDate', '--sort-direction', 'desc', '--filter-by', 'delivery van', '--json',
    ], commandConfig).run()

    expect(request(fetchMock).url).toBe(
      `${BASE}/Assets?status=DISPOSED&page=2&pageSize=50&orderBy=DisposalDate&sortDirection=desc&filterBy=delivery+van`,
    )
    expect(JSON.parse(String(log.mock.calls[0][0]))).toEqual(items)
  })

  it.each([
    ['disposal ordering for assets that are not disposed', ['--order-by', 'DisposalPrice'], /only valid with --status DISPOSED/],
    ['an unknown status', ['--status', 'draft'], /--status/],
    ['a page size above the API limit of 200', ['--page-size', '201'], /page-size/],
  ])('rejects %s before calling Xero', async (_case, argv, message) => {
    const fetchMock = mockAssetsApi()

    await expect(new AssetsList(argv, commandConfig).run()).rejects.toThrow(message)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('tells the user to log in again when the token lacks the assets scope', async () => {
    xeroCallSpy().mockRejectedValue(new Error('Xero API error (401): AuthorizationUnsuccessful'))

    await expect(new AssetsList([], commandConfig).run()).rejects.toThrow(/"assets" scope.*xero login/)
  })

  it('does not blame the scope when Xero forbids the action', async () => {
    xeroCallSpy().mockRejectedValue(new Error('Xero API error (403)'))

    await expect(new AssetsList([], commandConfig).run()).rejects.toThrow(/^Xero API error \(403\)$/)
  })

  it('leaves unrelated API errors untouched', async () => {
    xeroCallSpy().mockRejectedValue(new Error('Xero API error (400): bad request'))

    await expect(new AssetsList([], commandConfig).run()).rejects.toThrow('Xero API error (400): bad request')
  })

  it('raises API failures in the shape the shared error handling understands, without the token', async () => {
    mockAssetsApi({status: 400, body: {message: 'Requested page size cannot exceed 200'}})

    const error = await new AssetsList([], commandConfig).run().catch((e: Error) => e)

    expect(sanitizeApiError(error as Error).message).toBe(
      'Xero API error (400): Requested page size cannot exceed 200',
    )
    expect((error as Error).message).not.toContain('token-1')
  })
})

describe('assets get', () => {
  it('fetches the asset by ID and keeps fields the SDK model does not know about', async () => {
    const asset = {
      assetId: 'asset-1',
      assetName: 'Van',
      description: 'Delivery van',
      bookDepreciationSetting: {depreciationMethod: 'StraightLine', effectiveFromDate: '2026-02-01T00:00:00'},
    }
    const fetchMock = mockAssetsApi({body: asset})
    const log = captureLog(AssetsGet)

    await new AssetsGet(['--asset-id', 'asset-1', '--json'], commandConfig).run()

    expect(request(fetchMock).url).toBe(`${BASE}/Assets/asset-1`)
    expect(JSON.parse(String(log.mock.calls[0][0]))).toEqual([asset])
  })
})

describe('assets get table output', () => {
  it.each([
    ['the setting (API-created assets)', {bookDepreciationSetting: {effectiveFromDate: '2026-10-05T00:00:00'}}, '2026-10-05'],
    ['the detail (UI-created assets)', {bookDepreciationDetail: {depreciationStartDate: '2026-09-10T00:00:00'}}, '2026-09-10'],
  ])('shows the depreciation start date from %s', async (_case, asset, expected) => {
    mockAssetsApi({body: {assetId: 'asset-1', ...asset}})
    const log = captureLog(AssetsGet)

    await new AssetsGet(['--asset-id', 'asset-1', '--csv'], commandConfig).run()

    const [header, row] = String(log.mock.calls[0][0]).split('\n')
    expect(row.split(',')[header.split(',').indexOf('Depreciation Start')]).toContain(expected)
  })
})

describe('assets create', () => {
  it('builds the asset from inline flags', async () => {
    const fetchMock = mockAssetsApi({
      body: {assetId: 'asset-1', assetName: 'Van', assetNumber: 'FA-0042', assetStatus: 'Draft'},
    })
    const log = captureLog(AssetsCreate)

    await new AssetsCreate([
      '--name', 'Van', '--asset-type-id', 'type-1', '--asset-number', 'FA-0042',
      '--description', 'Delivery van', '--purchase-date', '2026-01-15', '--purchase-price', '42000.50',
      '--depreciation-method', 'StraightLine', '--averaging-method', 'ActualDays',
      '--effective-life-years', '5', '--depreciation-calculation-method', 'Life',
      '--depreciation-start-date', '2026-02-01', '--cost-limit', '40000', '--residual-value', '1000',
      '--idempotency-key', 'key-1',
    ], commandConfig).run()

    const sent = request(fetchMock)
    expect(sent.url).toBe(`${BASE}/Assets`)
    expect(sent.method).toBe('POST')
    expect(sent.headers).toMatchObject({'idempotency-key': 'key-1', 'content-type': 'application/json'})
    expect(sent.body).toEqual({
      assetName: 'Van',
      assetNumber: 'FA-0042',
      assetTypeId: 'type-1',
      description: 'Delivery van',
      purchaseDate: '2026-01-15',
      purchasePrice: 42000.5,
      bookDepreciationSetting: {
        effectiveFromDate: '2026-02-01',
        depreciationMethod: 'StraightLine',
        averagingMethod: 'ActualDays',
        effectiveLifeYears: 5,
        depreciationCalculationMethod: 'Life',
        costLimit: 40000,
        residualValue: 1000,
      },
    })
    expect(log).toHaveBeenCalledWith('Asset created: FA-0042 - Van [Draft] (asset-1)')
  })

  it('sends the documented minimum request', async () => {
    const fetchMock = mockAssetsApi({body: {assetId: 'asset-1', assetName: 'Van'}})
    captureLog(AssetsCreate)

    await new AssetsCreate(['--name', 'Van', '--asset-number', 'FA-0042'], commandConfig).run()

    expect(request(fetchMock).body).toEqual({assetName: 'Van', assetNumber: 'FA-0042'})
    expect(request(fetchMock).headers).not.toHaveProperty('idempotency-key')
  })

  it('creates from a JSON file, sending it unchanged', async () => {
    const asset = {
      assetName: 'Van',
      assetNumber: 'FA-0042',
      assetStatus: 'Draft',
      purchaseDate: '2026-01-15T00:00:00',
      description: 'Delivery van',
      bookDepreciationSetting: {depreciationRate: 33, effectiveFromDate: '2026-02-01'},
    }
    const fetchMock = mockAssetsApi({body: {assetId: 'asset-1', ...asset}})
    const log = captureLog(AssetsCreate)

    await new AssetsCreate(['--file', await writeJson(asset), '--json'], commandConfig).run()

    expect(request(fetchMock).body).toEqual(asset)
    expect(JSON.parse(String(log.mock.calls[0][0]))).toEqual({assetId: 'asset-1', ...asset})
  })

  it.each([
    ['a missing name', ['--asset-number', 'FA-0042'], /assetName/],
    ['a missing asset number, which Xero requires', ['--name', 'Van'], /assetNumber: Asset number is required/],
    ['a non-numeric price', ['--name', 'Van', '--asset-number', 'FA-1', '--purchase-price', 'lots'], /purchasePrice/],
    [
      'a malformed date',
      ['--name', 'Van', '--asset-number', 'FA-1', '--purchase-date', '15/01/2026'],
      /purchaseDate: Date must be YYYY-MM-DD/,
    ],
    [
      'both a rate and an effective life',
      ['--name', 'Van', '--asset-number', 'FA-1', '--depreciation-rate', '25', '--effective-life-years', '4'],
      /Can't have both depreciationRate and effectiveLifeYears/,
    ],
    ['an over-long idempotency key', ['--name', 'Van', '--idempotency-key', 'k'.repeat(129)], /128 characters/],
  ])('rejects %s without calling Xero', async (_case, argv, message) => {
    const fetchMock = mockAssetsApi()

    await expect(new AssetsCreate(argv, commandConfig).run()).rejects.toThrow(message)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['a status other than Draft', {assetName: 'Van', assetNumber: 'FA-1', assetStatus: 'Registered'}, /only be created with a status of Draft/],
    ['an assetId, which would update instead', {assetName: 'Van', assetNumber: 'FA-1', assetId: 'asset-1'}, /assets update/],
  ])('rejects a file with %s', async (_case, payload, message) => {
    const fetchMock = mockAssetsApi()

    await expect(new AssetsCreate(['--file', await writeJson(payload)], commandConfig).run()).rejects.toThrow(message)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('assets update', () => {
  const existing = {
    assetId: 'asset-1',
    assetName: 'Van',
    assetNumber: 'FA-0042',
    assetStatus: 'Draft',
    description: 'Delivery van',
    purchaseDate: '2026-01-15T00:00:00',
    purchasePrice: 42000,
    warrantyExpiryDate: null,
    canRollback: true,
    accountingBookValue: 42000,
    bookDepreciationSetting: {
      depreciableObjectId: 'asset-1',
      depreciableObjectType: 'Asset',
      depreciationMethod: 'StraightLine',
      averagingMethod: 'ActualDays',
      depreciationRate: 20,
      depreciationCalculationMethod: 'Rate',
      effectiveFromDate: '2026-02-01T00:00:00',
    },
    bookDepreciationDetail: {currentAccumDepreciationAmount: 0},
  }

  it('fetches the asset and posts it back with only the requested fields changed', async () => {
    const fetchMock = mockAssetsApi({body: existing}, {body: {...existing, assetName: 'Van (2026)'}})
    const log = captureLog(AssetsUpdate)

    await new AssetsUpdate([
      '--asset-id', 'asset-1', '--name', 'Van (2026)', '--effective-life-years', '5',
    ], commandConfig).run()

    expect(request(fetchMock, 0)).toMatchObject({url: `${BASE}/Assets/asset-1`, method: 'GET'})
    const sent = request(fetchMock, 1)
    expect(sent).toMatchObject({url: `${BASE}/Assets`, method: 'POST'})
    expect(sent.body).toEqual({
      assetId: 'asset-1',
      assetName: 'Van (2026)',
      assetNumber: 'FA-0042',
      assetStatus: 'Draft',
      description: 'Delivery van',
      purchaseDate: '2026-01-15T00:00:00',
      purchasePrice: 42000,
      warrantyExpiryDate: null,
      bookDepreciationSetting: {
        depreciationMethod: 'StraightLine',
        averagingMethod: 'ActualDays',
        effectiveLifeYears: 5,
        depreciationCalculationMethod: 'Rate',
        effectiveFromDate: '2026-02-01T00:00:00',
      },
      bookDepreciationDetail: {currentAccumDepreciationAmount: 0},
    })
    expect(log).toHaveBeenCalledWith('Asset updated: FA-0042 - Van (2026) [Draft] (asset-1)')
  })

  it('sends a JSON file as the complete asset without fetching first', async () => {
    const payload = {assetId: 'asset-1', assetName: 'Van', assetNumber: 'FA-0042', assetStatus: 'Draft'}
    const fetchMock = mockAssetsApi({body: payload})
    captureLog(AssetsUpdate)

    await new AssetsUpdate(['--file', await writeJson(payload)], commandConfig).run()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(request(fetchMock)).toMatchObject({url: `${BASE}/Assets`, method: 'POST', body: payload})
  })

  it('adds the empty depreciation detail Xero needs when a file has settings but no detail', async () => {
    const payload = {assetId: 'asset-1', assetName: 'Van', bookDepreciationSetting: {depreciationRate: 20}}
    const fetchMock = mockAssetsApi({body: payload})
    captureLog(AssetsUpdate)

    await new AssetsUpdate(['--file', await writeJson(payload)], commandConfig).run()

    expect(request(fetchMock).body).toEqual({...payload, bookDepreciationDetail: {}})
  })

  it('has no status flag, because Xero does not allow status changes through the API', async () => {
    const fetchMock = mockAssetsApi()

    await expect(
      new AssetsUpdate(['--asset-id', 'asset-1', '--status', 'Registered'], commandConfig).run(),
    ).rejects.toThrow(/Nonexistent flag/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('takes the asset ID from --asset-id when the file omits it', async () => {
    const fetchMock = mockAssetsApi({body: {}})
    captureLog(AssetsUpdate)

    await new AssetsUpdate([
      '--asset-id', 'asset-1', '--file', await writeJson({assetName: 'Van'}),
    ], commandConfig).run()

    expect(request(fetchMock).body).toEqual({assetName: 'Van', assetId: 'asset-1'})
  })

  it.each([
    ['no asset ID', ['--name', 'Van'], /--asset-id/],
    ['no fields to change', ['--asset-id', 'asset-1'], /Nothing to update/],
    [
      'both a rate and an effective life',
      ['--asset-id', 'asset-1', '--depreciation-rate', '25', '--effective-life-years', '4'],
      /either --depreciation-rate or --effective-life-years/,
    ],
  ])('rejects %s without calling Xero', async (_case, argv, message) => {
    const fetchMock = mockAssetsApi()

    await expect(new AssetsUpdate(argv, commandConfig).run()).rejects.toThrow(message)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a file whose assetId conflicts with --asset-id', async () => {
    const fetchMock = mockAssetsApi()
    const file = await writeJson({assetId: 'asset-2', assetName: 'Van'})

    await expect(new AssetsUpdate(['--asset-id', 'asset-1', '--file', file], commandConfig).run()).rejects.toThrow(
      /does not match/,
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not post when a changed value is invalid', async () => {
    const fetchMock = mockAssetsApi({body: existing})

    await expect(
      new AssetsUpdate(['--asset-id', 'asset-1', '--purchase-price', 'lots'], commandConfig).run(),
    ).rejects.toThrow(/purchasePrice/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('mergeForUpdate', () => {
  it('replaces an effective life with a rate when the rate is set', () => {
    const merged = mergeForUpdate(
      {assetTypeId: 'type-1', locks: 2, bookDepreciationSetting: {effectiveLifeYears: 5, averagingMethod: 'FullMonth'}},
      {bookDepreciationSetting: {depreciationRate: 25}},
    )

    expect(merged).toEqual({
      assetTypeId: 'type-1',
      bookDepreciationSetting: {depreciationRate: 25, averagingMethod: 'FullMonth'},
    })
  })

  it('leaves a record without depreciation settings without any', () => {
    expect(mergeForUpdate({assetId: 'asset-1', assetName: 'Van'}, {assetName: 'Truck'})).toEqual({
      assetId: 'asset-1',
      assetName: 'Truck',
    })
  })
})

describe('assets types', () => {
  const vehicles = {
    assetTypeId: 'type-1',
    assetTypeName: 'Vehicles',
    fixedAssetAccountId: 'acc-1',
    depreciationExpenseAccountId: 'acc-2',
    accumulatedDepreciationAccountId: 'acc-3',
    bookDepreciationSetting: {
      depreciationMethod: 'DiminishingValue100',
      averagingMethod: 'FullMonth',
      depreciationRate: 40,
      depreciationCalculationMethod: 'Rate',
    },
  }

  it('lists asset types', async () => {
    const fetchMock = mockAssetsApi({body: [vehicles]})
    const log = captureLog(AssetsTypesList)

    await new AssetsTypesList(['--json'], commandConfig).run()

    expect(request(fetchMock).url).toBe(`${BASE}/AssetTypes`)
    expect(JSON.parse(String(log.mock.calls[0][0]))).toEqual([vehicles])
  })

  it('creates an asset type from inline flags', async () => {
    const {assetTypeId: _id, ...newType} = vehicles
    const fetchMock = mockAssetsApi({body: vehicles})
    const log = captureLog(AssetsTypesCreate)

    await new AssetsTypesCreate([
      '--name', 'Vehicles', '--fixed-asset-account-id', 'acc-1',
      '--depreciation-expense-account-id', 'acc-2', '--accumulated-depreciation-account-id', 'acc-3',
      '--depreciation-method', 'DiminishingValue100', '--averaging-method', 'FullMonth',
      '--depreciation-rate', '40', '--depreciation-calculation-method', 'Rate',
    ], commandConfig).run()

    expect(request(fetchMock)).toMatchObject({url: `${BASE}/AssetTypes`, method: 'POST', body: newType})
    expect(log).toHaveBeenCalledWith('Asset type created: Vehicles (type-1)')
  })

  it.each([
    ['depreciation settings', ['--name', 'Vehicles', '--fixed-asset-account-id', 'a', '--depreciation-expense-account-id', 'b', '--accumulated-depreciation-account-id', 'c'], /bookDepreciationSetting/],
    ['the three accounts', ['--name', 'Vehicles', '--depreciation-rate', '40'], /fixedAssetAccountId/],
  ])('requires %s for a new asset type', async (_case, argv, message) => {
    const fetchMock = mockAssetsApi()

    await expect(new AssetsTypesCreate(argv, commandConfig).run()).rejects.toThrow(message)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('updates an asset type found in the list, changing only the requested fields', async () => {
    const other = {...vehicles, assetTypeId: 'type-2', assetTypeName: 'Computers'}
    const fetchMock = mockAssetsApi({body: [other, {...vehicles, locks: 0}]}, {body: vehicles})
    const log = captureLog(AssetsTypesUpdate)

    await new AssetsTypesUpdate([
      '--asset-type-id', 'type-1', '--name', 'Fleet', '--depreciation-rate', '25',
    ], commandConfig).run()

    expect(request(fetchMock, 0)).toMatchObject({url: `${BASE}/AssetTypes`, method: 'GET'})
    expect(request(fetchMock, 1)).toMatchObject({url: `${BASE}/AssetTypes`, method: 'POST'})
    expect(request(fetchMock, 1).body).toEqual({
      ...vehicles,
      assetTypeName: 'Fleet',
      bookDepreciationSetting: {...vehicles.bookDepreciationSetting, depreciationRate: 25},
    })
    expect(log).toHaveBeenCalledWith('Asset type updated: Vehicles (type-1)')
  })

  it('fails without posting when the asset type does not exist', async () => {
    const fetchMock = mockAssetsApi({body: [vehicles]})

    await expect(
      new AssetsTypesUpdate(['--asset-type-id', 'missing', '--name', 'Fleet'], commandConfig).run(),
    ).rejects.toThrow('Asset type not found: missing')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sends a JSON file as the complete asset type without fetching first', async () => {
    const fetchMock = mockAssetsApi({body: vehicles})
    captureLog(AssetsTypesUpdate)

    await new AssetsTypesUpdate(['--file', await writeJson(vehicles)], commandConfig).run()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(request(fetchMock)).toMatchObject({url: `${BASE}/AssetTypes`, method: 'POST', body: vehicles})
  })

  it('rejects an update with no asset type ID', async () => {
    const fetchMock = mockAssetsApi()

    await expect(new AssetsTypesUpdate(['--name', 'Fleet'], commandConfig).run()).rejects.toThrow(/--asset-type-id/)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('assets settings', () => {
  it('prints the organisation asset settings', async () => {
    const settings = {assetNumberPrefix: 'FA-', assetNumberSequence: '0007', optInForTax: false}
    const fetchMock = mockAssetsApi({body: settings})
    const log = captureLog(AssetsSettings)

    await new AssetsSettings(['--json'], commandConfig).run()

    expect(request(fetchMock).url).toBe(`${BASE}/Settings`)
    expect(JSON.parse(String(log.mock.calls[0][0]))).toEqual([settings])
  })
})
