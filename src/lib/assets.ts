import {Flags} from '@oclif/core'
import type {XeroClient} from 'xero-node'
import {getClientHeaders} from './get-client-headers.js'
import {AVERAGING_METHODS, DEPRECIATION_CALCULATION_METHODS, DEPRECIATION_METHODS} from './validators.js'

const ASSETS_BASE_URL = 'https://api.xero.com/assets.xro/1.0'

export type AssetRecord = Record<string, unknown>

interface AssetsRequestOptions {
  method?: 'GET' | 'POST'
  query?: Record<string, string | number | undefined>
  body?: unknown
  idempotencyKey?: string
}

/**
 * Calls the Assets API directly rather than through xero-node's AssetApi.
 * The SDK models lag the API: its serializer silently drops documented fields
 * such as `description` and `bookDepreciationSetting.effectiveFromDate` in
 * both directions, which would lose data on create, update and read.
 *
 * Failures are thrown in the same JSON shape the SDK uses so withRetry's
 * 401 refresh, rate-limit and error-sanitising logic applies unchanged.
 */
export async function assetsRequest<T = AssetRecord>(
  xero: XeroClient,
  tenantId: string,
  path: string,
  options: AssetsRequestOptions = {},
): Promise<T> {
  const url = new URL(`${ASSETS_BASE_URL}${path}`)
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value))
  }

  const headers: Record<string, string> = {
    ...getClientHeaders().headers,
    authorization: `Bearer ${xero.readTokenSet().access_token}`,
    'xero-tenant-id': tenantId,
    accept: 'application/json',
  }
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })

  const text = await response.text()
  let body: unknown
  try {
    body = text ? JSON.parse(text) : undefined
  } catch {
    body = undefined
  }

  if (!response.ok) {
    const retryAfter = response.headers.get('retry-after')
    throw new Error(
      JSON.stringify({
        response: {
          statusCode: response.status,
          body,
          headers: retryAfter ? {'retry-after': retryAfter} : {},
        },
        body,
      }),
    )
  }

  return body as T
}

export const depreciationFlags = {
  'depreciation-method': Flags.string({
    description: 'Book depreciation method',
    options: [...DEPRECIATION_METHODS],
  }),
  'averaging-method': Flags.string({
    description: 'Book depreciation averaging method',
    options: [...AVERAGING_METHODS],
  }),
  'depreciation-rate': Flags.string({
    description: 'Depreciation rate, e.g. 25 (cannot be combined with --effective-life-years)',
  }),
  'effective-life-years': Flags.string({
    description: 'Effective life in years, e.g. 5 (cannot be combined with --depreciation-rate)',
  }),
  'depreciation-calculation-method': Flags.string({
    description: 'How depreciation is calculated: by Rate, by Life, or None',
    options: [...DEPRECIATION_CALCULATION_METHODS],
  }),
}

/** Depreciation settings that only apply to an asset, not an asset type. */
export const assetDepreciationFlags = {
  ...depreciationFlags,
  'depreciation-start-date': Flags.string({description: 'Date depreciation starts (YYYY-MM-DD)'}),
  'cost-limit': Flags.string({
    description: 'Value of the asset to depreciate, if less than its cost',
  }),
  'residual-value': Flags.string({description: 'Value of the asset remaining once fully depreciated'}),
}

export const idempotencyKeyFlag = {
  'idempotency-key': Flags.string({
    description: 'Idempotency key to safely retry the request (max 128 characters)',
  }),
}

export function checkIdempotencyKey(key: string | undefined): string | undefined {
  if (key !== undefined && (key.length === 0 || key.length > 128)) {
    throw new Error('--idempotency-key must be between 1 and 128 characters')
  }
  return key
}

/** Converts an optional numeric flag; invalid input becomes NaN so schema validation rejects it. */
export function toNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  return value.trim() === '' ? Number.NaN : Number(value)
}

/** Drops undefined values; returns undefined when nothing is left. */
export function compact<T extends Record<string, unknown>>(obj: T): Partial<T> | undefined {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined)
  return entries.length ? (Object.fromEntries(entries) as Partial<T>) : undefined
}

export function depreciationSettingFromFlags(flags: {
  'depreciation-method'?: string
  'averaging-method'?: string
  'depreciation-rate'?: string
  'effective-life-years'?: string
  'depreciation-calculation-method'?: string
  'depreciation-start-date'?: string
  'cost-limit'?: string
  'residual-value'?: string
}): AssetRecord | undefined {
  return compact({
    effectiveFromDate: flags['depreciation-start-date'],
    depreciationMethod: flags['depreciation-method'],
    averagingMethod: flags['averaging-method'],
    depreciationRate: toNumber(flags['depreciation-rate']),
    effectiveLifeYears: toNumber(flags['effective-life-years']),
    depreciationCalculationMethod: flags['depreciation-calculation-method'],
    costLimit: toNumber(flags['cost-limit']),
    residualValue: toNumber(flags['residual-value']),
  })
}

// Values Xero calculates and returns; they are not sent back on update.
const READ_ONLY_FIELDS = ['canRollback', 'accountingBookValue', 'isDeleteEnabledForDate', 'metaData', 'locks']
const READ_ONLY_SETTING_FIELDS = ['depreciableObjectId', 'depreciableObjectType', 'bookEffectiveDateOfChangeId']

function omit(record: AssetRecord, keys: string[]): AssetRecord {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)))
}

/**
 * Builds an update payload by layering the requested changes over the record
 * Xero currently holds. Updates are a POST of the whole record, so starting
 * from the existing one keeps every field the user did not ask to change.
 */
export function mergeForUpdate(existing: AssetRecord, changes: AssetRecord): AssetRecord {
  const {bookDepreciationSetting: settingChanges, ...topLevelChanges} = changes
  const merged: AssetRecord = {...omit(existing, READ_ONLY_FIELDS), ...topLevelChanges}

  const existingSetting = existing.bookDepreciationSetting as AssetRecord | undefined
  if (existingSetting || settingChanges) {
    const changesToSetting = (settingChanges ?? {}) as AssetRecord
    const setting = {...omit(existingSetting ?? {}, READ_ONLY_SETTING_FIELDS), ...changesToSetting}
    // Xero rejects a setting carrying both; the one being set replaces the other.
    if (changesToSetting.depreciationRate !== undefined) delete setting.effectiveLifeYears
    if (changesToSetting.effectiveLifeYears !== undefined) delete setting.depreciationRate
    merged.bookDepreciationSetting = setting
  }

  return merged
}

/**
 * Xero fails with a 500 when an update carries depreciation settings but no
 * depreciation detail object; an empty one is enough.
 */
export function withDepreciationDetail(asset: AssetRecord): AssetRecord {
  if (asset.bookDepreciationSetting && !asset.bookDepreciationDetail) {
    return {...asset, bookDepreciationDetail: {}}
  }
  return asset
}

/**
 * Xero answers 401 "AuthorizationUnsuccessful" when the token lacks the scope
 * for an API, which is what users who logged in before the CLI requested
 * `assets` will see. Point them at the fix instead of a bare status code.
 * (403 is not a scope problem: Xero uses it for actions the API does not allow.)
 */
export async function withAssetsScopeHint<T>(call: Promise<T>): Promise<T> {
  try {
    return await call
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/^Xero API error \(401\)/.test(message)) {
      throw new Error(
        `${message}. The Assets API needs the "assets" scope (or "assets.read" for read-only commands) — ` +
          'run "xero login" again to grant it.',
      )
    }
    throw error
  }
}
