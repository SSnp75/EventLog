// King County's portal terms (https://data.kingcounty.gov/terms) require this legend, prominently
// displayed, wherever its data is used.
export const KING_COUNTY_LEGEND = 'data provided by permission of King County'

// The agent stores Socrata events as "socrata:<dataset id>:<row key>". These are the King County dataset ids.
const KING_COUNTY_DATASET_IDS = new Set(['ixih-h5vd', 'ihej-kxp4'])
const SOCRATA_PREFIX = 'socrata:'

// True for an event read from a King County dataset. User-created events have no external id.
export function needsKingCountyLegend(externalId: string | null): boolean {
  if (!externalId) {
    return false
  }
  const withoutProvider = externalId.startsWith(SOCRATA_PREFIX)
    ? externalId.slice(SOCRATA_PREFIX.length)
    : externalId
  return KING_COUNTY_DATASET_IDS.has(withoutProvider.split(':')[0])
}
