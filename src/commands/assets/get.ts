import {Flags} from '@oclif/core'
import {BaseCommand} from '../../base-command.js'
import {assetsRequest, withAssetsScopeHint} from '../../lib/assets.js'
import {formatCurrency, formatDate} from '../../lib/formatters.js'

export default class AssetsGet extends BaseCommand {
  static override description = 'Show a single fixed asset, including its depreciation settings'

  static override examples = [
    '<%= config.bin %> assets get --asset-id 00000000-0000-0000-0000-000000000001',
    '<%= config.bin %> assets get --asset-id 00000000-0000-0000-0000-000000000001 --json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
    'asset-id': Flags.string({description: 'Asset ID', required: true}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AssetsGet)

    const result = await withAssetsScopeHint(
      this.xeroCall(flags, (xero, tenantId) =>
        assetsRequest(xero, tenantId, `/Assets/${encodeURIComponent(flags['asset-id'])}`),
      ),
    )

    // Xero reports the start date on the setting for assets created through the
    // API and on the detail for assets created in the Xero UI.
    const setting = result?.bookDepreciationSetting as Record<string, unknown> | undefined
    const detail = result?.bookDepreciationDetail as Record<string, unknown> | undefined
    const format = this.getOutputFormat(flags)
    const row =
      format === 'table' || format === 'csv'
        ? {...result, depreciationStart: setting?.effectiveFromDate ?? detail?.depreciationStartDate}
        : result

    this.outputFormatted(
      [row],
      [
        {key: 'assetId', header: 'ID'},
        {key: 'assetNumber', header: 'Number'},
        {key: 'assetName', header: 'Name'},
        {key: 'description', header: 'Description'},
        {key: 'assetStatus', header: 'Status'},
        {key: 'assetTypeId', header: 'Asset Type ID'},
        {key: 'purchaseDate', header: 'Purchase Date', format: (v) => formatDate(v)},
        {key: 'purchasePrice', header: 'Purchase Price', format: (v) => formatCurrency(v)},
        {key: 'accountingBookValue', header: 'Book Value', format: (v) => formatCurrency(v)},
        {key: 'serialNumber', header: 'Serial Number'},
        {key: 'warrantyExpiryDate', header: 'Warranty Expiry', format: (v) => formatDate(v)},
        {key: 'bookDepreciationSetting.depreciationMethod', header: 'Depreciation Method'},
        {key: 'bookDepreciationSetting.averagingMethod', header: 'Averaging Method'},
        {key: 'bookDepreciationSetting.depreciationRate', header: 'Rate'},
        {key: 'bookDepreciationSetting.effectiveLifeYears', header: 'Life (Years)'},
        {key: 'depreciationStart', header: 'Depreciation Start', format: (v) => formatDate(v)},
        {
          key: 'bookDepreciationDetail.currentAccumDepreciationAmount',
          header: 'Accum. Depreciation',
          format: (v) => formatCurrency(v),
        },
      ],
      flags,
    )
  }
}
