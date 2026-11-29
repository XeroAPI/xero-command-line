import {BaseCommand} from '../../base-command.js'
import {assetsRequest, withAssetsScopeHint} from '../../lib/assets.js'
import {formatDate} from '../../lib/formatters.js'

export default class AssetsSettings extends BaseCommand {
  static override description = 'Show the fixed asset settings for the organisation'

  static override examples = [
    '<%= config.bin %> assets settings',
    '<%= config.bin %> assets settings --json',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AssetsSettings)

    const result = await withAssetsScopeHint(
      this.xeroCall(flags, (xero, tenantId) => assetsRequest(xero, tenantId, '/Settings')),
    )

    this.outputFormatted(
      [result],
      [
        {key: 'assetNumberPrefix', header: 'Number Prefix'},
        {key: 'assetNumberSequence', header: 'Next Number'},
        {key: 'assetStartDate', header: 'Start Date', format: (v) => formatDate(v)},
        {key: 'lastDepreciationDate', header: 'Last Depreciation', format: (v) => formatDate(v)},
        {key: 'defaultGainOnDisposalAccountId', header: 'Gain on Disposal Account ID'},
        {key: 'defaultLossOnDisposalAccountId', header: 'Loss on Disposal Account ID'},
        {key: 'defaultCapitalGainOnDisposalAccountId', header: 'Capital Gain Account ID'},
        {key: 'optInForTax', header: 'Tax Depreciation'},
      ],
      flags,
    )
  }
}
