import {Flags} from '@oclif/core'
import {BaseCommand} from '../../base-command.js'
import {
  assetDepreciationFlags,
  assetsRequest,
  checkIdempotencyKey,
  compact,
  depreciationSettingFromFlags,
  idempotencyKeyFlag,
  mergeForUpdate,
  toNumber,
  withAssetsScopeHint,
  withDepreciationDetail,
  type AssetRecord,
} from '../../lib/assets.js'
import {assetUpdateSchema, formatZodError} from '../../lib/validators.js'

export default class AssetsUpdate extends BaseCommand {
  static override description = `Update a draft or registered fixed asset in Xero

With inline flags, the asset is fetched first and only the fields you pass are changed.
With --file, the file is sent as the complete asset: Xero clears any field it leaves out.
The status cannot be changed through the API; register or dispose assets in Xero.`

  static override examples = [
    '<%= config.bin %> assets update --asset-id 00000000-0000-0000-0000-000000000001 --name "Delivery Van (2026)"',
    '<%= config.bin %> assets update --asset-id 00000000-0000-0000-0000-000000000001 --purchase-price 41500 --depreciation-rate 20',
    '<%= config.bin %> assets update --file asset-update.json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
    file: Flags.string({description: 'JSON file with the complete asset, including assetId'}),
    'asset-id': Flags.string({description: 'Asset ID to update'}),
    name: Flags.string({description: 'Asset name'}),
    'asset-number': Flags.string({description: 'Asset number (must be unique)'}),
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
    const {flags} = await this.parse(AssetsUpdate)
    const idempotencyKey = checkIdempotencyKey(flags['idempotency-key'])
    if (flags['depreciation-rate'] !== undefined && flags['effective-life-years'] !== undefined) {
      this.error('Use either --depreciation-rate or --effective-life-years, not both')
    }

    let fileData: AssetRecord | undefined
    if (flags.file) {
      fileData = this.readJsonFile(flags.file) as AssetRecord
      if (flags['asset-id'] && fileData.assetId && fileData.assetId !== flags['asset-id']) {
        this.error('--asset-id does not match the assetId in the file')
      }
      fileData = withDepreciationDetail({...fileData, assetId: fileData.assetId ?? flags['asset-id']})
      this.validate(fileData)
    } else if (!flags['asset-id']) {
      this.error('Provide --asset-id (or --file with an assetId)')
    }

    const changes = compact({
      assetName: flags.name,
      assetNumber: flags['asset-number'],
      assetTypeId: flags['asset-type-id'],
      description: flags.description,
      purchaseDate: flags['purchase-date'],
      purchasePrice: toNumber(flags['purchase-price']),
      serialNumber: flags['serial-number'],
      warrantyExpiryDate: flags['warranty-expiry-date'],
      bookDepreciationSetting: depreciationSettingFromFlags(flags),
    })
    if (!fileData && !changes) {
      this.error('Nothing to update — pass at least one field to change')
    }

    const result = await withAssetsScopeHint(
      this.xeroCall(flags, async (xero, tenantId) => {
        let body = fileData
        if (!body) {
          const assetId = flags['asset-id'] as string
          const existing = await assetsRequest(xero, tenantId, `/Assets/${encodeURIComponent(assetId)}`)
          body = mergeForUpdate(existing, {...changes, assetId})
          this.validate(body)
        }
        return assetsRequest(xero, tenantId, '/Assets', {method: 'POST', body, idempotencyKey})
      }),
    )

    if (flags.json) {
      this.log(JSON.stringify(result, null, 2))
    } else {
      const number = result?.assetNumber ? `${result.assetNumber} - ` : ''
      this.log(`Asset updated: ${number}${result?.assetName} [${result?.assetStatus}] (${result?.assetId})`)
    }
  }

  private validate(data: AssetRecord): void {
    const parsed = assetUpdateSchema.safeParse(data)
    if (!parsed.success) {
      this.error(`Validation errors:\n${formatZodError(parsed.error)}`)
    }
  }
}
