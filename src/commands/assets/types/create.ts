import {Flags} from '@oclif/core'
import {BaseCommand} from '../../../base-command.js'
import {
  assetsRequest,
  checkIdempotencyKey,
  compact,
  depreciationFlags,
  depreciationSettingFromFlags,
  idempotencyKeyFlag,
  withAssetsScopeHint,
  type AssetRecord,
} from '../../../lib/assets.js'
import {assetTypeCreateSchema, formatZodError} from '../../../lib/validators.js'

export default class AssetsTypesCreate extends BaseCommand {
  static override description = 'Create a fixed asset type in Xero'

  static override examples = [
    '<%= config.bin %> assets types create --name "Computer Equipment" --fixed-asset-account-id 00000000-0000-0000-0000-000000000001 --depreciation-expense-account-id 00000000-0000-0000-0000-000000000002 --accumulated-depreciation-account-id 00000000-0000-0000-0000-000000000003 --depreciation-method StraightLine --averaging-method ActualDays --depreciation-rate 25 --depreciation-calculation-method Rate',
    '<%= config.bin %> assets types create --file asset-type.json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
    file: Flags.string({description: 'JSON file with asset type data'}),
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
    const {flags} = await this.parse(AssetsTypesCreate)
    const idempotencyKey = checkIdempotencyKey(flags['idempotency-key'])

    const data: AssetRecord = flags.file
      ? (this.readJsonFile(flags.file) as AssetRecord)
      : compact({
        assetTypeName: flags.name,
        fixedAssetAccountId: flags['fixed-asset-account-id'],
        depreciationExpenseAccountId: flags['depreciation-expense-account-id'],
        accumulatedDepreciationAccountId: flags['accumulated-depreciation-account-id'],
        bookDepreciationSetting: depreciationSettingFromFlags(flags),
      }) ?? {}

    const parsed = assetTypeCreateSchema.safeParse(data)
    if (!parsed.success) {
      this.error(`Validation errors:\n${formatZodError(parsed.error)}`)
    }

    const result = await withAssetsScopeHint(
      this.xeroCall(flags, (xero, tenantId) =>
        assetsRequest(xero, tenantId, '/AssetTypes', {method: 'POST', body: data, idempotencyKey}),
      ),
    )

    if (flags.json) {
      this.log(JSON.stringify(result, null, 2))
    } else {
      this.log(`Asset type created: ${result?.assetTypeName} (${result?.assetTypeId})`)
    }
  }
}
