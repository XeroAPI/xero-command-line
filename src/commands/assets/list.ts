import {Flags} from '@oclif/core'
import {BaseCommand} from '../../base-command.js'
import {assetsRequest, withAssetsScopeHint, type AssetRecord} from '../../lib/assets.js'
import {formatCurrency, formatDate} from '../../lib/formatters.js'
import {ASSET_ORDER_BY_VALUES, ASSET_STATUS_QUERY_VALUES} from '../../lib/validators.js'

export default class AssetsList extends BaseCommand {
  static override description = 'List fixed assets in Xero (one status at a time)'

  static override examples = [
    '<%= config.bin %> assets list',
    '<%= config.bin %> assets list --status DRAFT',
    '<%= config.bin %> assets list --status DISPOSED --order-by DisposalDate --sort-direction desc',
    '<%= config.bin %> assets list --filter-by "laptop" --page 2 --page-size 50',
  ]

  static override flags = {
    ...BaseCommand.baseFlags,
    status: Flags.string({
      description: 'Asset status to list',
      options: [...ASSET_STATUS_QUERY_VALUES],
      default: 'REGISTERED',
    }),
    page: Flags.integer({description: 'Page number', default: 1, min: 1}),
    'page-size': Flags.integer({description: 'Number of assets per page (Xero default: 10)', min: 1, max: 200}),
    'order-by': Flags.string({
      description: 'Field to sort by (DisposalDate and DisposalPrice only apply to DISPOSED assets)',
      options: [...ASSET_ORDER_BY_VALUES],
    }),
    'sort-direction': Flags.string({description: 'Sort direction', options: ['asc', 'desc']}),
    'filter-by': Flags.string({
      description: 'Only assets whose name, number, description or asset type name contains this text',
    }),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AssetsList)

    const orderBy = flags['order-by']
    if ((orderBy === 'DisposalDate' || orderBy === 'DisposalPrice') && flags.status !== 'DISPOSED') {
      this.error(`--order-by ${orderBy} is only valid with --status DISPOSED`)
    }

    const result = await withAssetsScopeHint(
      this.xeroCall(flags, async (xero, tenantId) => {
        const response = await assetsRequest<{items?: AssetRecord[]}>(xero, tenantId, '/Assets', {
          query: {
            status: flags.status,
            page: flags.page,
            pageSize: flags['page-size'],
            orderBy,
            sortDirection: flags['sort-direction'],
            filterBy: flags['filter-by'],
          },
        })
        return response?.items ?? []
      }),
    )

    this.outputFormatted(
      result,
      [
        {key: 'assetId', header: 'ID'},
        {key: 'assetNumber', header: 'Number'},
        {key: 'assetName', header: 'Name'},
        {key: 'assetStatus', header: 'Status'},
        {key: 'purchaseDate', header: 'Purchase Date', format: (v) => formatDate(v)},
        {key: 'purchasePrice', header: 'Purchase Price', format: (v) => formatCurrency(v)},
        {key: 'accountingBookValue', header: 'Book Value', format: (v) => formatCurrency(v)},
      ],
      flags,
    )
  }
}
