import {Flags} from '@oclif/core'
import {BaseCommand} from '../../base-command.js'
import {
  assetDepreciationFlags,
  assetsRequest,
  checkIdempotencyKey,
  compact,
  depreciationSettingFromFlags,
  idempotencyKeyFlag,
  toNumber,
  withAssetsScopeHint,
  type AssetRecord,
} from '../../lib/assets.js'
import {assetCreateSchema, formatZodError} from '../../lib/validators.js'

export default class AssetsCreate extends BaseCommand {
  static override description = 'Create a draft fixed asset in Xero'

  static override examples = [
    '<%= config.bin %> assets create --name "MacBook Pro" --asset-number FA-0041',
    '<%= config.bin %> assets create --name "Delivery Van" --asset-number FA-0042 --asset-type-id 00000000-0000-0000-0000-000000000001 --purchase-date 2026-01-15 --purchase-price 42000 --depreciation-method StraightLine --averaging-method ActualDays --effective-life-years 5 --depreciation-calculation-method Life --depreciation-start-date 2026-02-01',
    '<%= config.bin %> assets create --file asset.json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
    file: Flags.string({description: 'JSON file with asset data'}),
    name: Flags.string({description: 'Asset name'}),
    'asset-number': Flags.string({
      description: 'Asset number (must be unique; "assets settings" shows the next available number)',
    }),
    'asset-type-id': Flags.string({description: 'Asset type ID (see "assets types list")'}),
    description: Flags.string({description: 'Asset description'}),
    'purchase-date': Flags.string({description: 'Purchase date (YYYY-MM-DD)'}),
    'purchase-price': Flags.string({description: 'Purchase price'}),
    'serial-number': Flags.string({description: 'Serial number'}),
    'warranty-expiry-date': Flags.string({description: 'Warranty expiry date (YYYY-MM-DD)'}),
    ...assetDepreciationFlags,
    ...idempotencyKeyFlag,
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AssetsCreate)
    const idempotencyKey = checkIdempotencyKey(flags['idempotency-key'])

    const data: AssetRecord = flags.file
      ? (this.readJsonFile(flags.file) as AssetRecord)
      : compact({
        assetName: flags.name,
        assetNumber: flags['asset-number'],
        assetTypeId: flags['asset-type-id'],
        description: flags.description,
        purchaseDate: flags['purchase-date'],
        purchasePrice: toNumber(flags['purchase-price']),
        serialNumber: flags['serial-number'],
        warrantyExpiryDate: flags['warranty-expiry-date'],
        bookDepreciationSetting: depreciationSettingFromFlags(flags),
      }) ?? {}

    const parsed = assetCreateSchema.safeParse(data)
    if (!parsed.success) {
      this.error(`Validation errors:\n${formatZodError(parsed.error)}`)
    }

    const result = await withAssetsScopeHint(
      this.xeroCall(flags, (xero, tenantId) =>
        assetsRequest(xero, tenantId, '/Assets', {method: 'POST', body: data, idempotencyKey}),
      ),
    )

    if (flags.json) {
      this.log(JSON.stringify(result, null, 2))
    } else {
      const number = result?.assetNumber ? `${result.assetNumber} - ` : ''
      this.log(`Asset created: ${number}${result?.assetName} [${result?.assetStatus}] (${result?.assetId})`)
    }
  }
}
