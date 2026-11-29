import {z} from 'zod'

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')

export const lineItemSchema = z.object({
  description: z.string().min(1, 'Description is required'),
  quantity: z.number().positive('Quantity must be positive'),
  unitAmount: z.number().nonnegative('Unit amount must be non-negative'),
  accountCode: z.string().min(1, 'Account code is required'),
  taxType: z.string().min(1, 'Tax type is required'),
  itemCode: z.string().optional(),
  tracking: z.array(z.object({
    name: z.string(),
    option: z.string(),
    trackingCategoryID: z.string(),
  })).max(2).optional(),
})

export const invoiceCreateSchema = z.object({
  contactId: z.string().min(1, 'Contact ID is required'),
  type: z.enum(['ACCREC', 'ACCPAY']),
  lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
  date: dateSchema.optional(),
  reference: z.string().optional(),
})

export const invoiceUpdateSchema = z.object({
  invoiceId: z.string().min(1, 'Invoice ID is required'),
  contactId: z.string().optional(),
  lineItems: z.array(lineItemSchema).min(1).optional(),
  date: dateSchema.optional(),
  dueDate: dateSchema.optional(),
  reference: z.string().optional(),
})

export const contactCreateSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email format').optional(),
  phone: z.string().optional(),
})

export const contactUpdateSchema = z.object({
  contactId: z.string().min(1, 'Contact ID is required'),
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email format').optional(),
  phone: z.string().optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  address: z.object({
    addressLine1: z.string(),
    addressLine2: z.string().optional(),
    city: z.string().optional(),
    region: z.string().optional(),
    postalCode: z.string().optional(),
    country: z.string().optional(),
  }).optional(),
})

export const quoteCreateSchema = z.object({
  contactId: z.string().min(1, 'Contact ID is required'),
  lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
  title: z.string().optional(),
  summary: z.string().optional(),
  terms: z.string().optional(),
  reference: z.string().optional(),
  quoteNumber: z.string().optional(),
  date: z.string().optional(),
})

export const quoteUpdateSchema = z.object({
  quoteId: z.string().min(1, 'Quote ID is required'),
  contactId: z.string().optional(),
  lineItems: z.array(lineItemSchema).min(1).optional(),
  title: z.string().optional(),
  summary: z.string().optional(),
  terms: z.string().optional(),
  reference: z.string().optional(),
  quoteNumber: z.string().optional(),
  date: dateSchema.optional(),
  expiryDate: dateSchema.optional(),
})

export const creditNoteCreateSchema = z.object({
  contactId: z.string().min(1, 'Contact ID is required'),
  lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
  reference: z.string().optional(),
})

export const creditNoteUpdateSchema = z.object({
  creditNoteId: z.string().min(1, 'Credit note ID is required'),
  contactId: z.string().optional(),
  lineItems: z.array(lineItemSchema).min(1).optional(),
  date: dateSchema.optional(),
  reference: z.string().optional(),
})

export const journalLineSchema = z.object({
  accountCode: z.string().min(1, 'Account code is required'),
  lineAmount: z.number(),
  description: z.string().optional(),
  taxType: z.string().optional(),
})

export const journalCreateSchema = z.object({
  narration: z.string().min(1, 'Narration is required'),
  manualJournalLines: z.array(journalLineSchema).min(2, 'At least two journal lines are required'),
  date: dateSchema.optional(),
  lineAmountTypes: z.enum(['EXCLUSIVE', 'INCLUSIVE', 'NO_TAX']).optional(),
  status: z.enum(['DRAFT', 'POSTED', 'DELETED', 'VOIDED', 'ARCHIVED']).optional(),
  url: z.string().url().optional(),
  showOnCashBasisReports: z.boolean().optional(),
})

export const journalUpdateSchema = z.object({
  manualJournalID: z.string().min(1, 'Manual journal ID is required'),
  narration: z.string().min(1, 'Narration is required'),
  manualJournalLines: z.array(journalLineSchema).min(2, 'At least two journal lines are required'),
  date: dateSchema.optional(),
  lineAmountTypes: z.enum(['EXCLUSIVE', 'INCLUSIVE', 'NO_TAX']).optional(),
  status: z.enum(['DRAFT', 'POSTED', 'DELETED', 'VOIDED', 'ARCHIVED']).optional(),
  url: z.string().url().optional(),
  showOnCashBasisReports: z.boolean().optional(),
})

export const bankTransactionCreateSchema = z.object({
  type: z.enum(['RECEIVE', 'SPEND']),
  bankAccountId: z.string().min(1, 'Bank account ID is required'),
  contactId: z.string().min(1, 'Contact ID is required'),
  lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required'),
  date: dateSchema.optional(),
  reference: z.string().optional(),
})

export const bankTransactionUpdateSchema = z.object({
  bankTransactionId: z.string().min(1, 'Bank transaction ID is required'),
  contactId: z.string().optional(),
  lineItems: z.array(lineItemSchema).min(1).optional(),
  type: z.enum(['RECEIVE', 'SPEND']).optional(),
  date: dateSchema.optional(),
  reference: z.string().optional(),
})

export const paymentCreateSchema = z.object({
  invoiceId: z.string().min(1, 'Invoice ID is required'),
  accountId: z.string().min(1, 'Account ID is required'),
  amount: z.number().positive('Amount must be positive'),
  date: dateSchema.optional(),
  reference: z.string().optional(),
})

export const itemCreateSchema = z.object({
  code: z.string().min(1, 'Code is required'),
  name: z.string().min(1, 'Name is required'),
  description: z.string().optional(),
  purchaseDescription: z.string().optional(),
  isTrackedAsInventory: z.boolean().optional(),
  inventoryAssetAccountCode: z.string().optional(),
  salesDetails: z.object({
    unitPrice: z.number(),
    accountCode: z.string().optional(),
    taxType: z.string().optional(),
  }).optional(),
  purchaseDetails: z.object({
    unitPrice: z.number(),
    accountCode: z.string().optional(),
    taxType: z.string().optional(),
  }).optional(),
})

export const itemUpdateSchema = itemCreateSchema.extend({
  itemId: z.string().min(1, 'Item ID is required'),
})

const accountTypes = ['BANK', 'CURRENT', 'CURRLIAB', 'DEPRECIATN', 'DIRECTCOSTS', 'EQUITY', 'EXPENSE', 'FIXED', 'INVENTORY', 'LIABILITY', 'NONCURRENT', 'OTHERINCOME', 'OVERHEADS', 'PREPAYMENT', 'REVENUE', 'SALES', 'TERMLIAB', 'PAYG'] as const

export const ACCOUNT_TYPES = accountTypes
// PAYPAL exists as a bank account type but Xero does not allow creating PayPal accounts via the API.
export const BANK_ACCOUNT_TYPES = ['BANK', 'CREDITCARD'] as const
export const ACCOUNT_STATUSES = ['ACTIVE', 'ARCHIVED'] as const

const accountCode = z.string().min(1, 'Code is required').max(10, 'Code must be 10 characters or fewer')
const accountName = z.string().min(1, 'Name is required').max(150, 'Name must be 150 characters or fewer')
const accountDescription = z.string().max(4000, 'Description must be 4000 characters or fewer')

const BANK_ONLY_FIELDS = ['bankAccountNumber', 'bankAccountType', 'currencyCode'] as const

export const accountCreateSchema = z
  .object({
    name: accountName,
    code: accountCode.optional(),
    type: z.enum([...accountTypes], {message: `Type must be one of: ${accountTypes.join(', ')}`}),
    description: accountDescription.optional(),
    taxType: z.string().optional(),
    bankAccountNumber: z.string().min(1).optional(),
    bankAccountType: z
      .enum([...BANK_ACCOUNT_TYPES], {message: `Bank account type must be one of: ${BANK_ACCOUNT_TYPES.join(', ')}`})
      .optional(),
    currencyCode: z.string().length(3, 'Currency code must be a 3-letter code, e.g. NZD').optional(),
    enablePaymentsToAccount: z.boolean().optional(),
    showInExpenseClaims: z.boolean().optional(),
    addToWatchlist: z.boolean().optional(),
  })
  .superRefine((account, ctx) => {
    if (account.type === 'BANK') {
      if (!account.bankAccountNumber) {
        ctx.addIssue({code: 'custom', path: ['bankAccountNumber'], message: 'Bank account number is required for BANK accounts'})
      }
      return
    }
    if (!account.code) {
      ctx.addIssue({code: 'custom', path: ['code'], message: 'Code is required'})
    }
    for (const field of BANK_ONLY_FIELDS) {
      if (account[field] !== undefined) {
        ctx.addIssue({code: 'custom', path: [field], message: 'Only valid for BANK accounts'})
      }
    }
  })

export const accountUpdateSchema = z
  .object({
    accountId: z.string().min(1, 'Account ID is required'),
    name: accountName.optional(),
    code: accountCode.optional(),
    type: z.enum([...accountTypes], {message: `Type must be one of: ${accountTypes.join(', ')}`}).optional(),
    description: accountDescription.optional(),
    status: z.enum([...ACCOUNT_STATUSES], {message: 'Status must be ACTIVE or ARCHIVED'}).optional(),
    taxType: z.string().optional(),
    bankAccountNumber: z.string().min(1).optional(),
    currencyCode: z.string().length(3, 'Currency code must be a 3-letter code, e.g. NZD').optional(),
    enablePaymentsToAccount: z.boolean().optional(),
    showInExpenseClaims: z.boolean().optional(),
    addToWatchlist: z.boolean().optional(),
  })
  .superRefine((account, ctx) => {
    const {accountId: _accountId, status, ...otherFields} = account
    const hasOtherFields = Object.values(otherFields).some(value => value !== undefined)
    if (status === 'ARCHIVED' && hasOtherFields) {
      ctx.addIssue({
        code: 'custom',
        path: ['status'],
        message: 'An account cannot be archived in the same update as other changes — archive it separately',
      })
    }
  })

export const trackingCategoryCreateSchema = z.object({
  name: z.string().min(1, 'Name is required'),
})

export const trackingCategoryUpdateSchema = z.object({
  trackingCategoryId: z.string().min(1, 'Tracking category ID is required'),
  name: z.string().optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
})

export const trackingOptionsCreateSchema = z.object({
  trackingCategoryId: z.string().min(1, 'Tracking category ID is required'),
  optionNames: z.array(z.string().min(1)).min(1).max(10),
})

export const trackingOptionsUpdateSchema = z.object({
  trackingCategoryId: z.string().min(1, 'Tracking category ID is required'),
  options: z.array(z.object({
    trackingOptionId: z.string().min(1),
    name: z.string().optional(),
    status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  })).min(1).max(10),
})

// File-mode passthrough schemas: validate only minimum required fields,
// then forward the entire file payload untouched to the Xero API.
export const contactFileCreateSchema = z.object({
  name: z.string().min(1, 'Name is required'),
}).passthrough()

export const contactFileUpdateSchema = z.object({
  contactID: z.string().min(1, 'Contact ID is required'),
}).passthrough()

export const invoiceFileCreateSchema = z.object({
  type: z.enum(['ACCREC', 'ACCPAY']),
  lineItems: z.array(z.object({}).passthrough()).min(1, 'At least one line item is required'),
}).passthrough()

export const invoiceFileUpdateSchema = z.object({
  invoiceID: z.string().min(1, 'Invoice ID is required'),
}).passthrough()

export const quoteFileCreateSchema = z.object({
  lineItems: z.array(z.object({}).passthrough()).min(1, 'At least one line item is required'),
}).passthrough()

export const quoteFileUpdateSchema = z.object({
  quoteID: z.string().min(1, 'Quote ID is required'),
}).passthrough()

export const bankTransactionFileCreateSchema = z.object({
  type: z.enum(['RECEIVE', 'SPEND']),
  lineItems: z.array(z.object({}).passthrough()).min(1, 'At least one line item is required'),
}).passthrough()

export const bankTransactionFileUpdateSchema = z.object({
  bankTransactionID: z.string().min(1, 'Bank transaction ID is required'),
}).passthrough()

export const creditNoteFileCreateSchema = z.object({
  lineItems: z.array(z.object({}).passthrough()).min(1, 'At least one line item is required'),
}).passthrough()

export const creditNoteFileUpdateSchema = z.object({
  creditNoteID: z.string().min(1, 'Credit note ID is required'),
}).passthrough()

export const paymentFileCreateSchema = z.object({
  amount: z.number().positive('Amount must be positive'),
}).passthrough()

export const itemFileCreateSchema = z.object({
  code: z.string().min(1, 'Code is required'),
  name: z.string().min(1, 'Name is required'),
}).passthrough()

export const itemFileUpdateSchema = z.object({
  itemID: z.string().min(1, 'Item ID is required'),
}).passthrough()

export const accountFileUpdateSchema = z.object({
  accountID: z.string().min(1, 'Account ID is required'),
}).passthrough()

export const journalFileCreateSchema = z.object({
  narration: z.string().min(1, 'Narration is required'),
  journalLines: z.array(z.object({}).passthrough()).min(2, 'At least two journal lines are required'),
}).passthrough()

export const journalFileUpdateSchema = z.object({
  manualJournalID: z.string().min(1, 'Manual journal ID is required'),
  narration: z.string().min(1, 'Narration is required'),
  journalLines: z.array(z.object({}).passthrough()).min(2, 'At least two journal lines are required'),
}).passthrough()

export const trackingOptionsFileUpdateSchema = z.object({
  trackingCategoryId: z.string().min(1, 'Tracking category ID is required'),
  options: z.array(z.object({
    trackingOptionId: z.string().min(1),
  }).passthrough()).min(1).max(10),
}).passthrough()

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map(issue => `  ${issue.path.join('.')}: ${issueMessage(issue)}`)
    .join('\n')
}

/** A missing field reads as "Required" rather than zod's "Invalid input: expected string, received undefined". */
function issueMessage(issue: z.ZodError['issues'][number]): string {
  if (issue.code === 'invalid_type' && issue.message.endsWith('received undefined')) return 'Required'
  return issue.message
}

// Assets API (fixed assets)
export const ASSET_STATUSES = ['Draft', 'Registered', 'Disposed'] as const
export const ASSET_STATUS_QUERY_VALUES = ['DRAFT', 'REGISTERED', 'DISPOSED'] as const
export const ASSET_ORDER_BY_VALUES = [
  'AssetType',
  'AssetName',
  'AssetNumber',
  'PurchaseDate',
  'PurchasePrice',
  'DisposalDate',
  'DisposalPrice',
] as const
export const DEPRECIATION_METHODS = [
  'NoDepreciation',
  'StraightLine',
  'DiminishingValue100',
  'DiminishingValue150',
  'DiminishingValue200',
  'FullDepreciation',
] as const
export const AVERAGING_METHODS = ['FullMonth', 'ActualDays'] as const
export const DEPRECIATION_CALCULATION_METHODS = ['Rate', 'Life', 'None'] as const

const assetDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?)?$/, 'Date must be YYYY-MM-DD')

const bookDepreciationSettingFields = z
  .object({
    effectiveFromDate: assetDateSchema.nullable().optional(),
    depreciationMethod: z.enum(DEPRECIATION_METHODS).optional(),
    averagingMethod: z.enum(AVERAGING_METHODS).optional(),
    depreciationRate: z.number().nonnegative().nullable().optional(),
    effectiveLifeYears: z.number().int().nonnegative().nullable().optional(),
    depreciationCalculationMethod: z.enum(DEPRECIATION_CALCULATION_METHODS).optional(),
    costLimit: z.number().nullable().optional(),
    residualValue: z.number().nullable().optional(),
  })
  .passthrough()

export const bookDepreciationSettingSchema = bookDepreciationSettingFields.refine(
  s => s.depreciationRate == null || s.effectiveLifeYears == null,
  {message: "Can't have both depreciationRate and effectiveLifeYears"},
)

export const bookDepreciationDetailSchema = z
  .object({
    depreciationStartDate: assetDateSchema.optional(),
    costLimit: z.number().nullable().optional(),
    residualValue: z.number().nullable().optional(),
    priorAccumDepreciationAmount: z.number().optional(),
    currentAccumDepreciationAmount: z.number().optional(),
    currentCapitalGain: z.number().optional(),
    currentGainLoss: z.number().optional(),
    businessUseCapitalGain: z.number().optional(),
    businessUseCurrentGainLoss: z.number().optional(),
    privateUseCapitalGain: z.number().optional(),
    privateUseCurrentGainLoss: z.number().optional(),
    initialDeductionPercentage: z.number().nullable().optional(),
  })
  .passthrough()

const assetFields = {
  assetName: z.string().min(1, 'Asset name is required'),
  assetTypeId: z.string().nullable().optional(),
  assetNumber: z.string().optional(),
  description: z.string().nullable().optional(),
  purchaseDate: assetDateSchema.nullable().optional(),
  purchasePrice: z.number().nullable().optional(),
  disposalDate: assetDateSchema.nullable().optional(),
  disposalPrice: z.number().nullable().optional(),
  assetStatus: z.enum(ASSET_STATUSES).optional(),
  warrantyExpiryDate: assetDateSchema.nullable().optional(),
  serialNumber: z.string().nullable().optional(),
  bookDepreciationSetting: bookDepreciationSettingSchema.optional(),
  bookDepreciationDetail: bookDepreciationDetailSchema.optional(),
}

export const assetCreateSchema = z
  .object({
    ...assetFields,
    assetId: z
      .undefined({error: 'Not allowed when creating — use "assets update" to change an existing asset'})
      .optional(),
    assetNumber: z
      .string({error: 'Asset number is required ("assets settings" shows the next available number)'})
      .min(1, 'Asset number is required ("assets settings" shows the next available number)'),
    assetStatus: z.literal('Draft', {error: 'Assets can only be created with a status of Draft'}).optional(),
  })
  .passthrough()

// Updates are validated against a record read back from Xero, which can carry
// both a rate and a life, so the either/or rule is only enforced on create.
export const assetUpdateSchema = z
  .object({
    ...assetFields,
    assetId: z.string().min(1, 'Asset ID is required'),
    bookDepreciationSetting: bookDepreciationSettingFields.optional(),
  })
  .passthrough()

const assetTypeFields = {
  assetTypeName: z.string().min(1, 'Asset type name is required'),
  fixedAssetAccountId: z.string().min(1, 'Fixed asset account ID is required'),
  depreciationExpenseAccountId: z.string().min(1, 'Depreciation expense account ID is required'),
  accumulatedDepreciationAccountId: z.string().min(1, 'Accumulated depreciation account ID is required'),
  bookDepreciationSetting: bookDepreciationSettingSchema,
}

export const assetTypeCreateSchema = z
  .object({
    ...assetTypeFields,
    assetTypeId: z
      .undefined({error: 'Not allowed when creating — use "assets types update" to change an existing asset type'})
      .optional(),
  })
  .passthrough()

export const assetTypeUpdateSchema = z
  .object({
    ...assetTypeFields,
    assetTypeId: z.string().min(1, 'Asset type ID is required'),
    bookDepreciationSetting: bookDepreciationSettingFields,
  })
  .passthrough()
