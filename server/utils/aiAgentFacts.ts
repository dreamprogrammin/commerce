import type { SupabaseClient } from '@supabase/supabase-js'
import type { TeamLight } from '~/utils/aiAgentTeam'
import { DRAFTS_PER_DAY } from '~/utils/aiAgentDrafts'
import { akPourStale } from '~/utils/aiKnowledge'
import { AGENT_BUDGET_USD } from '~/utils/aiKnowledgeCleanup'
import { MC_STALE_HOURS } from '~/utils/aiMerchant'
import { agentTeamPulse, anthropicKey, moneyLeft } from './aiAgentDrafts'
import { agentResultsState } from './aiAgentResults'
import { aiKnowledgeNotInstalled, latestRefresh } from './aiKnowledge'
import { cleanupNotInstalled } from './aiKnowledgeCleanup'
import { aiLeaseRows, AK_CLEAN_LEASE } from './aiLease'
import { aiMerchantInfo } from './aiMerchant'
import { searchConsoleKey } from './searchConsole'

const count = (r: { count: number | null, error: unknown }) => r.error ? 0 : r.count ?? 0

function fail(error: { message: string }): never {
  throw createError({ statusCode: 500, message: error.message })
}

/**
 * Лёгкая сводка для обхода Главного со всей админки (8.12.2026). Владелец:
 * роботы бегают по всем разделам, «но при этом работа должна в
 * действительности идти». Страница «Прокачать ИИ» читает все запросы
 * покупателей (на бою 3 640 строк, ~660 КБ), а сводка — только счётчики и
 * время: её можно звать при каждом открытии админки.
 *
 * Чего в ней нет — узнаётся делом. Непроверенных запросов не сосчитать без
 * самих запросов: «пора чистить», если последний налив Search Console позже
 * последней чистки. Длину очереди Писателя знает только сервер при записи.
 * null — знаний ещё нет на этой базе (миграция).
 */
export async function agentLightFacts(db: SupabaseClient, now = new Date()): Promise<TeamLight | null> {
  const [refresh, keyRaw, merchant, cleanLease, installed, rules, hidden, examples, demandAll, demandWith, results, money, aiKey, pulse] = await Promise.all([
    latestRefresh(db),
    searchConsoleKey(db),
    aiMerchantInfo(db),
    aiLeaseRows(db, [AK_CLEAN_LEASE.key]),
    // HEAD к несуществующей таблице отвечает 204 — установку проверяем обычным GET
    db.from('ai_knowledge_checks').select('phrase').limit(1),
    db.from('ai_knowledge_rules').select('id', { count: 'exact', head: true }).eq('kind', 'rule'),
    db.from('ai_knowledge_rules').select('id', { count: 'exact', head: true }).eq('kind', 'stop').in('source', ['auto', 'ai']),
    db.from('ai_agent_drafts').select('id', { count: 'exact', head: true }).eq('result_verdict', 'better'),
    db.from('product_search_volume').select('product_id', { count: 'exact', head: true }),
    db.from('product_search_volume').select('product_id', { count: 'exact', head: true }).gt('search_volume', 0),
    agentResultsState(db),
    moneyLeft(db, now),
    anthropicKey(db),
    agentTeamPulse(db, now),
  ])
  if (aiKnowledgeNotInstalled(refresh.error))
    return null
  if (refresh.error)
    fail(refresh.error)

  const key = keyRaw === 'not-installed' ? 'not-installed' : keyRaw ? 'ok' : 'no-key'
  const info = refresh.info
  const shop = merchant && merchant !== 'not-installed' ? merchant : null
  // Чистка: налив Search Console позже последней чистки — новые запросы ещё не разобраны
  const cleanedAt = cleanLease[0]?.value?.at ?? null
  const cleanDue = !!info && (!cleanedAt || info.at > cleanedAt)
  const better = results?.checked.find(r => r.verdict === 'better') ?? null
  // Пульса нет — нет черновиков на этой базе (миграция)
  const writer = pulse ? { key: aiKey, spentUsd: money.spentUsd, budgetUsd: AGENT_BUDGET_USD, globalOut: money.globalOut, perDay: DRAFTS_PER_DAY } : null

  return {
    gsc: { key: key === 'ok', stale: key === 'ok' && akPourStale(info?.at, now), at: info?.at ?? null },
    merchantStale: key === 'ok' && merchant !== 'not-installed' && akPourStale(shop?.at, now, MC_STALE_HOURS),
    cleanup: cleanupNotInstalled(installed.error)
      ? null
      : { total: info?.phrases ?? 0, left: cleanDue ? null : 0, hidden: count(hidden) },
    // Пульс без спроса (null) — миграции спроса нет
    demand: pulse?.demandDue === null || !pulse ? null : { products: count(demandAll), withVolume: count(demandWith) },
    results: results ? { waiting: results.waiting, nextDay: results.nextDay, key: results.key, lastBetter: better ? { name: better.name, at: better.checkedAt } : null } : null,
    writer,
    know: { phrases: info?.phrases ?? 0, shopping: shop?.products ?? null, rules: count(rules), examples: count(examples) },
    pulse,
  }
}
