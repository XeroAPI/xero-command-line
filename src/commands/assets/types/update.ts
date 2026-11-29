import {Flags} from '@oclif/core'
import {BaseCommand} from '../../../base-command.js'
import {
  assetsRequest,
  checkIdempotencyKey,
  compact,
  depreciationFlags,
  depreciationSettingFromFlags,
  idempotencyKeyFlag,
  mergeForUpdate,
  withAssetsScopeHint,
  type AssetRecord,
} from '../../../lib/assets.js'
import {assetTypeUpdateSchema, formatZodError} from '../../../lib/validators.js'

export default class AssetsTypesUpdate extends BaseCommand {
  static override description = `Update a fixed asset type in Xero

With inline flags, the asset type is fetched first and only the fields you pass are changed.
With --file, the file is sent as the complete asset type, so include every field you want to keep.`

  static override examples = [
    '<%= config.bin %> assets types update --asset-type-id 00000000-0000-0000-0000-000000000001 --name "IT Equipment"',
    '<%= config.bin %> assets types update --asset-type-id 00000000-0000-0000-0000-000000000001 --depreciation-rate 40',
    '<%= config.bin %> assets types update --file asset-type-update.json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
    file: Flags.string({description: 'JSON file with the complete asset type, including assetTypeId'}),
    'asset-type-id': Flags.string({description: 'Asset type ID to update'}),
    name: Flags.string({description: 'Asset type name'}),
    'fixed-asset-account-id': Flags.string({description: 'Account ID of the fixed asset account'}),
    'depreciation-expense-account-id': Flags.string({description: 'Account ID of the depreciation expense account'}),
    'accumulated-depreciation-account-id': Flags.string({
      description: 'Account ID of the accumulated depreciation account',
    }),
    ...depreciationFlags,
    ...idempotencyKeyFlag,
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AssetsTypesUpdate)
    const idempotencyKey = checkIdempotencyKey(flags['idempotency-key'])
    if (flags['depreciation-rate'] !== undefined && flags['effective-life-years'] !== undefined) {
      this.error('Use either --depreciation-rate or --effective-life-years, not both')
    }

    let fileData: AssetRecord | undefined
    if (flags.file) {
      fileData = this.readJsonFile(flags.file) as AssetRecord
      if (flags['asset-type-id'] && fileData.assetTypeId && fileData.assetTypeId !== flags['asset-type-id']) {
        this.error('--asset-type-id does not match the assetTypeId in the file')
      }
      fileData = {...fileData, assetTypeId: fileData.assetTypeId ?? flags['asset-type-id']}
      this.validate(fileData)
    } else if (!flags['asset-type-id']) {
      this.error('Provide --asset-type-id (or --file with an assetTypeId)')
    }

    const changes = compact({
      assetTypeName: flags.name,
      fixedAssetAccountId: flags['fixed-asset-account-id'],
      depreciationExpenseAccountId: flags['depreciation-expense-account-id'],
      accumulatedDepreciationAccountId: flags['accumulated-depreciation-account-id'],
      bookDepreciationSetting: depreciationSettingFromFlags(flags),
    })
    if (!fileData && !changes) {
      this.error('Nothing to update — pass at least one field to change')
    }

    const result = await withAssetsScopeHint(
      this.xeroCall(flags, async (xero, tenantId) => {
        let body = fileData
        if (!body) {
          // The API has no single asset type lookup, so find it in the full list.
          const assetTypeId = flags['asset-type-id'] as string
          const types = (await assetsRequest<AssetRecord[]>(xero, tenantId, '/AssetTypes')) ?? []
          const existing = types.find(type => type.assetTypeId === assetTypeId)
          if (!existing) {
            throw new Error(`Asset type not found: ${assetTypeId}`)
          }
          body = mergeForUpdate(existing, {...changes, assetTypeId})
          this.validate(body)
        }
        return assetsRequest(xero, tenantId, '/AssetTypes', {method: 'POST', body, idempotencyKey})
      }),
    )

    if (flags.json) {
      this.log(JSON.stringify(result, null, 2))
    } else {
      this.log(`Asset type updated: ${result?.assetTypeName} (${result?.assetTypeId})`)
    }
  }

  private validate(data: AssetRecord): void {
    const parsed = assetTypeUpdateSchema.safeParse(data)
    if (!parsed.success) {
      this.error(`Validation errors:\n${formatZodError(parsed.error)}`)
    }
  }
}
