import { AGENT_BUDGET_USD } from '~/utils/aiKnowledgeCleanup'
import { BUY_BUDGET_USD } from '~/utils/buyTeam'
import { agentSpent } from '../../../utils/aiKnowledgeCleanup'

/**
 * Бюджеты команд агентов за месяц по Алматы — для «Платных сервисов»
 * (18.12.2026). Расход — из журнала агента, как у самих команд.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const now = new Date()
  const [seo, buy] = await Promise.all([agentSpent(db, now, 'knowledge'), agentSpent(db, now, 'buy')])
  return {
    teams: [
      { id: 'seo', title: 'Команда SEO («Прокачать ИИ»)', spentUsd: seo, budgetUsd: AGENT_BUDGET_USD },
      { id: 'buy', title: 'Команда закупа (Читатель, Оценщик, Описатель)', spentUsd: buy, budgetUsd: BUY_BUDGET_USD },
    ],
  }
})
