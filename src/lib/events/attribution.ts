// King County's portal terms (https://data.kingcounty.gov/terms) require this legend, prominently
// displayed, wherever its data is used.
export const KING_COUNTY_LEGEND = 'data provided by permission of King County'

// Socrata external ids are "<dataset id>:<row key>". These are the King County dataset ids.
const KING_COUNTY_DATASET_IDS = new Set(['ixih-h5vd', 'ihej-kxp4'])

// True for an event read from a King County dataset. User-created events have no external id.
export function needsKingCountyLegend(externalId: string | null): boolean {
  if (!externalId) {
    return false
  }
  return KING_COUNTY_DATASET_IDS.has(externalId.split(':')[0])
}
