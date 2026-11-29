import {BaseCommand} from '../../../base-command.js'
import {assetsRequest, withAssetsScopeHint, type AssetRecord} from '../../../lib/assets.js'

export default class AssetsTypesList extends BaseCommand {
  static override description = 'List fixed asset types in Xero'

  static override examples = [
    '<%= config.bin %> assets types list',
    '<%= config.bin %> assets types list --json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AssetsTypesList)

    const result = await withAssetsScopeHint(
      this.xeroCall(flags, async (xero, tenantId) => {
        const response = await assetsRequest<AssetRecord[]>(xero, tenantId, '/AssetTypes')
        return response ?? []
      }),
    )

    this.outputFormatted(
      result,
      [
        {key: 'assetTypeId', header: 'ID'},
        {key: 'assetTypeName', header: 'Name'},
        {key: 'bookDepreciationSetting.depreciationMethod', header: 'Depreciation Method'},
        {key: 'bookDepreciationSetting.averagingMethod', header: 'Averaging Method'},
        {key: 'bookDepreciationSetting.depreciationRate', header: 'Rate'},
        {key: 'bookDepreciationSetting.effectiveLifeYears', header: 'Life (Years)'},
        {key: 'locks', header: 'Locks'},
      ],
      flags,
    )
  }
}
