/**
 * Usage is whole, like limits: rows synced before that rule held decimals
 * (13.2 cores). Round them up once, as the sync now does.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  for (const col of ['used_cpu_cores', 'used_memory_gib', 'used_storage_gib']) {
    const rows = await knex('config_quotas')
      .select('project', 'location', col)
      .whereNotNull(col);
    for (const r of rows) {
      const v = Math.max(0, Math.ceil(r[col]));
      if (v !== r[col]) {
        await knex('config_quotas')
          .where({ project: r.project, location: r.location })
          .update({ [col]: v });
      }
    }
  }
};

/** Rounding can't be undone; nothing to revert. */
exports.down = async function down() {};
