/** A registry entry creates one cleanup request, even under concurrent scans. */
exports.up = async function up(knex) {
  if (await knex.schema.hasColumn('platform_requests', 'cleanup_key')) return;
  await knex.schema.alterTable('platform_requests', table => {
    table.string('cleanup_key', 1024).nullable().unique();
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('platform_requests', table => {
    table.dropColumn('cleanup_key');
  });
};
