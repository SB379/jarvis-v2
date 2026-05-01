import { getHistory, appendTurn } from './short-term.js'
import { remember, recall, getEntity, upsertEntity, getAllEntityNames, summarizeAndCompressSession } from './long-term.js'

export default {
  getHistory,
  appendTurn,
  remember,
  recall,
  getEntity,
  upsertEntity,
  getAllEntityNames,
  summarizeAndCompressSession,
}
