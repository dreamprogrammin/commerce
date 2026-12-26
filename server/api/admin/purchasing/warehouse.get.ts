/** «Склад Ухтышки» на «Умном закупе»: что кончается, цены поставщиков, что едет — `server/utils/warehouse.ts`. */
export default defineEventHandler(async event => loadWarehouse(await requireAdmin(event)))
