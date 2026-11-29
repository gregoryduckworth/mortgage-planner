/** Headers shared by the client and the server for /api/scenarios. */

/** On GET: the saved file couldn't be read and was moved aside under this name. */
export const RECOVERED_HEADER = "x-scenarios-recovered";
/** On PUT: the browser tab the save came from. */
export const CLIENT_ID_HEADER = "x-client-id";
/** On PUT: the save's place in its tab's sequence, so an older save can't land after a newer one. */
export const SAVE_SEQ_HEADER = "x-save-seq";
